"""Core business logic for the Office domain.

All financial math uses integer paise. Rounding uses standard round-half-away-from-zero
for GST calculations so totals are deterministic and transparent.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import json
import re
from typing import Any, Optional
import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .adapters import PeerAdapter, PeerAdapterError
from .config import get_settings
from .errors import OfficeError
from .models import (
    Course,
    Document,
    Enquiry,
    EnquiryEvent,
    Enrollment,
    IdempotencyRecord,
    Invoice,
    InvoiceItem,
    Learner,
    OfficeSetting,
    ParentLink,
    Payment,
)
from .schemas import (
    ChargeSyncResult,
    CourseOut,
    DocumentOut,
    EnquiryOut,
    EnrollmentOut,
    InstructorPayrollRow,
    InvoiceItemOut,
    InvoiceOut,
    LearnerOut,
    OwnerReportOut,
    PayrollReportOut,
)


REQUIRED_DOC_TYPES = {"id_proof", "address_proof", "photo"}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8].upper()}"


def normalize_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    return digits[-10:] if len(digits) >= 10 else digits


def round_paise(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def get_or_create_settings(db: Session) -> OfficeSetting:
    row = db.get(OfficeSetting, "default")
    if not row:
        cfg = get_settings()
        row = OfficeSetting(
            id="default",
            gst_rate_bps=cfg.default_gst_rate_bps,
            gst_inclusive=cfg.default_gst_inclusive,
            extra_lesson_price_paise=cfg.default_extra_lesson_price_paise,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def generate_next_learner_id(db: Session) -> str:
    ids = db.execute(select(Learner.id)).scalars().all()
    max_num = 0
    for lid in ids:
        m = re.fullmatch(r"L(\d+)", lid)
        if m:
            max_num = max(max_num, int(m.group(1)))
    return f"L{max_num + 1:02d}"


def generate_next_enrollment_id(db: Session) -> str:
    ids = db.execute(select(Enrollment.id)).scalars().all()
    max_num = 0
    for eid in ids:
        m = re.fullmatch(r"E(\d+)", eid)
        if m:
            max_num = max(max_num, int(m.group(1)))
    return f"E{max_num + 1:02d}"


def generate_invoice_number(db: Session, issue_date: date) -> str:
    count = db.execute(select(func.count()).select_from(Invoice)).scalar_one()
    return f"FG/{issue_date.strftime('%Y%m')}/{count + 1:04d}"


def generate_receipt_number(db: Session, received_at: datetime) -> str:
    count = db.execute(select(func.count()).select_from(Payment)).scalar_one()
    return f"RCP/{received_at.strftime('%Y%m')}/{count + 1:04d}"


def find_learners_by_phone(db: Session, phone: str) -> list[Learner]:
    norm = normalize_phone(phone)
    if not norm:
        return []
    candidates = db.execute(select(Learner)).scalars().all()
    return [c for c in candidates if normalize_phone(c.phone) == norm]


def refresh_learner_document_status(db: Session, learner_id: str) -> str:
    learner = db.get(Learner, learner_id)
    if not learner:
        return "missing"
    docs = db.execute(select(Document).where(Document.learner_id == learner_id)).scalars().all()
    sig_types = {"enrollment_signature", "admin_verification_signature"}
    actual_docs = [d for d in docs if d.doc_type not in sig_types]
    if not actual_docs:
        learner.document_status = "missing"
        db.flush()
        return "missing"

    by_type: dict[str, list[Document]] = {}
    for d in actual_docs:
        by_type.setdefault(d.doc_type, []).append(d)

    def _best_status(doc_type: str) -> str:
        items = by_type.get(doc_type, [])
        if any(x.status == "verified" for x in items):
            return "verified"
        if any(x.status == "received" for x in items):
            return "received"
        return "missing"

    statuses = [_best_status(t) for t in REQUIRED_DOC_TYPES]
    if all(s == "verified" for s in statuses) or all(d.status == "verified" for d in actual_docs):
        new_status = "verified"
    elif all(s in {"received", "verified"} for s in statuses):
        new_status = "received"
    elif any(s in {"received", "verified"} for s in statuses):
        new_status = "partial"
    else:
        new_status = "missing"

    learner.document_status = new_status
    db.flush()
    return new_status


def compute_invoice_totals(
    items: list[InvoiceItem],
    discount_paise: int,
    gst_rate_bps: int,
    gst_inclusive: bool,
    paid_paise: int,
) -> dict[str, int | str]:
    taxable_school = sum(i.amount_paise for i in items if not i.is_govt_fee and i.is_taxable)
    non_taxable_school = sum(i.amount_paise for i in items if not i.is_govt_fee and not i.is_taxable)
    govt_fee = sum(i.amount_paise for i in items if i.is_govt_fee)

    # Apply discount strictly to school charges (never govt fees)
    school_gross = taxable_school + non_taxable_school
    discount = max(0, min(discount_paise, school_gross))
    taxable_after_discount = max(0, taxable_school - discount)

    rate = Decimal(gst_rate_bps) / Decimal(10000)
    if gst_rate_bps <= 0 or taxable_after_discount <= 0:
        gst_paise = 0
        total_school = school_gross - discount
    elif gst_inclusive:
        # Base = gross / (1 + rate); GST = gross - base
        gross_dec = Decimal(taxable_after_discount)
        base_dec = gross_dec / (Decimal(1) + rate)
        gst_paise = round_paise(gross_dec - base_dec)
        total_school = school_gross - discount
    else:
        gst_paise = round_paise(Decimal(taxable_after_discount) * rate)
        total_school = (school_gross - discount) + gst_paise

    total_paise = total_school + govt_fee
    due_paise = max(0, total_paise - paid_paise)

    if total_paise == 0 or due_paise == 0:
        status = "paid" if paid_paise > 0 or total_paise == 0 else "unpaid"
    elif paid_paise > 0:
        status = "partial"
    else:
        status = "unpaid"

    return {
        "subtotal_paise": school_gross,
        "discount_paise": discount,
        "gst_paise": gst_paise,
        "govt_fee_paise": govt_fee,
        "total_paise": total_paise,
        "paid_paise": paid_paise,
        "due_paise": due_paise,
        "status": status,
    }


def recalculate_invoice(db: Session, invoice: Invoice) -> Invoice:
    db.flush()
    items = db.execute(select(InvoiceItem).where(InvoiceItem.invoice_id == invoice.id)).scalars().all()
    payments = db.execute(select(Payment).where(Payment.invoice_id == invoice.id)).scalars().all()
    paid_paise = sum(p.amount_paise for p in payments)

    if invoice.status == "void":
        invoice.paid_paise = paid_paise
        invoice.due_paise = 0
        db.flush()
        return invoice

    totals = compute_invoice_totals(
        items=items,
        discount_paise=invoice.discount_paise,
        gst_rate_bps=invoice.gst_rate_bps,
        gst_inclusive=invoice.gst_inclusive,
        paid_paise=paid_paise,
    )
    invoice.subtotal_paise = int(totals["subtotal_paise"])
    invoice.discount_paise = int(totals["discount_paise"])
    invoice.gst_paise = int(totals["gst_paise"])
    invoice.govt_fee_paise = int(totals["govt_fee_paise"])
    invoice.total_paise = int(totals["total_paise"])
    invoice.paid_paise = int(totals["paid_paise"])
    invoice.due_paise = int(totals["due_paise"])
    invoice.status = str(totals["status"])
    db.flush()
    return invoice


# --- Serialization Helpers ---
def learner_to_out(db: Session, learner: Learner) -> LearnerOut:
    links = db.execute(
        select(ParentLink.parent_user_id).where(
            ParentLink.learner_id == learner.id,
            ParentLink.verified.is_(True),
        )
    ).scalars().all()
    return LearnerOut(
        id=learner.id,
        name=learner.name,
        age=learner.age,
        phone=learner.phone,
        email=learner.email,
        address=learner.address,
        pickup=learner.pickup_location,
        pickup_location=learner.pickup_location,
        preferred_time=learner.preferred_time,
        preferred_vehicle_type=learner.preferred_vehicle_type,
        preference=learner.instructor_preference,
        instructor_preference=learner.instructor_preference,
        document_status=learner.document_status,
        has_ll=learner.has_ll,
        ll_number=learner.ll_number,
        has_dl=learner.has_dl,
        dl_number=learner.dl_number,
        guardian_name=learner.guardian_name,
        guardian_phone=learner.guardian_phone,
        notes=learner.notes,
        linked_parent_user_ids=list(links),
        created_at=learner.created_at,
        updated_at=learner.updated_at,
    )


def enrollment_to_out(enr: Enrollment) -> EnrollmentOut:
    return EnrollmentOut(
        id=enr.id,
        learner_id=enr.learner_id,
        course_id=enr.course_id,
        course_code=enr.course_code,
        course_name=enr.course_name_snapshot,
        source_enquiry_id=enr.source_enquiry_id,
        vehicle_type=enr.vehicle_type,
        price_paise=enr.price_paise_snapshot,
        included_lessons=enr.included_lessons,
        duration_min=enr.duration_min,
        simulator_count=enr.simulator_count,
        extra_price_paise=enr.extra_price_paise,
        includes_home_pickup=enr.includes_home_pickup_snapshot,
        includes_theory=enr.includes_theory_snapshot,
        includes_licence_assistance=enr.includes_licence_assistance_snapshot,
        includes_rto_booking=enr.includes_rto_booking_snapshot,
        includes_test_car=enr.includes_test_car_snapshot,
        payment_plan=enr.payment_plan,
        status=enr.status,
        enrolled_on=enr.enrolled_on,
        notes=enr.notes,
        created_at=enr.created_at,
        updated_at=enr.updated_at,
    )


def enquiry_to_out(db: Session, enq: Enquiry) -> EnquiryOut:
    matches = find_learners_by_phone(db, enq.phone)
    other_matches = [m.id for m in matches if m.id != enq.learner_id]
    return EnquiryOut(
        id=enq.id,
        learner_id=enq.learner_id,
        source=enq.source,
        stage=enq.stage,
        student_name=enq.student_name,
        age=enq.age,
        phone=enq.phone,
        email=enq.email,
        address=enq.address,
        preferred_vehicle_type=enq.preferred_vehicle_type,
        has_ll=enq.has_ll,
        ll_status=enq.ll_status,
        preferred_lesson_time=enq.preferred_lesson_time,
        pickup_location=enq.pickup_location,
        instructor_preference=enq.instructor_preference,
        trial_required=enq.trial_required,
        trial_booking_id=enq.trial_booking_id,
        trial_notes=enq.trial_notes,
        follow_up_date=enq.follow_up_date,
        enquiry_date=enq.enquiry_date,
        notes=enq.notes,
        converted_enrollment_id=enq.converted_enrollment_id,
        duplicate_phone_warning=len(other_matches) > 0,
        matching_learner_ids=[m.id for m in matches],
        events=list(enq.events),
        created_at=enq.created_at,
        updated_at=enq.updated_at,
    )


def document_to_out(doc: Document) -> DocumentOut:
    return DocumentOut(
        id=doc.id,
        learner_id=doc.learner_id,
        doc_type=doc.doc_type,
        title=doc.title,
        status=doc.status,
        file_name=doc.file_name,
        mime_type=doc.mime_type,
        size_bytes=doc.size_bytes,
        has_file=bool(doc.storage_path),
        signature_data_url=doc.signature_data_url,
        signed_at=doc.signed_at,
        verified_by=doc.verified_by,
        verified_at=doc.verified_at,
        notes=doc.notes,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
    )


def invoice_to_out(
    db: Session,
    inv: Invoice,
    *,
    learner_map: Optional[dict[str, Learner]] = None,
    items_override: Optional[list[InvoiceItem]] = None,
    payments_override: Optional[list[Payment]] = None,
) -> InvoiceOut:
    learner = learner_map.get(inv.learner_id) if learner_map is not None else db.get(Learner, inv.learner_id)
    items = (
        items_override
        if items_override is not None
        else db.execute(select(InvoiceItem).where(InvoiceItem.invoice_id == inv.id).order_by(InvoiceItem.created_at)).scalars().all()
    )
    payments = (
        payments_override
        if payments_override is not None
        else db.execute(select(Payment).where(Payment.invoice_id == inv.id).order_by(Payment.received_at)).scalars().all()
    )
    return InvoiceOut(
        id=inv.id,
        invoice_number=inv.invoice_number,
        learner_id=inv.learner_id,
        learner_name=learner.name if learner else None,
        enrollment_id=inv.enrollment_id,
        issue_date=inv.issue_date,
        due_date=inv.due_date,
        subtotal_paise=inv.subtotal_paise,
        discount_paise=inv.discount_paise,
        gst_rate_bps=inv.gst_rate_bps,
        gst_inclusive=inv.gst_inclusive,
        gst_paise=inv.gst_paise,
        govt_fee_paise=inv.govt_fee_paise,
        total_paise=inv.total_paise,
        paid_paise=inv.paid_paise,
        due_paise=inv.due_paise,
        status=inv.status,
        notes=inv.notes,
        items=[InvoiceItemOut.model_validate(i) for i in items],
        payments=payments,
        created_at=inv.created_at,
        updated_at=inv.updated_at,
    )


# --- Idempotency Helper ---
def get_idempotent_response(db: Session, key: Optional[str], method: str, path: str) -> Optional[tuple[int, Any]]:
    if not key:
        return None
    rec = db.execute(
        select(IdempotencyRecord).where(
            IdempotencyRecord.key == key,
            IdempotencyRecord.method == method,
            IdempotencyRecord.path == path,
        )
    ).scalar_one_or_none()
    if not rec:
        return None
    return rec.status_code, json.loads(rec.response_json)


def store_idempotent_response(db: Session, key: Optional[str], method: str, path: str, status_code: int, payload: Any) -> None:
    if not key:
        return
    rec = IdempotencyRecord(
        id=new_id("IDEM"),
        key=key,
        method=method,
        path=path,
        status_code=status_code,
        response_json=json.dumps(payload, default=str),
    )
    db.add(rec)
    db.commit()


# --- Enrollment Creation with Snapshotting & Optional Auto-Invoice ---
def create_enrollment_with_snapshot(
    db: Session,
    *,
    learner_id: str,
    course_code: str,
    payment_plan: str,
    enrolled_on: date,
    source_enquiry_id: Optional[str] = None,
    existing_licence_confirmed: bool = False,
    create_invoice: bool = True,
    discount_paise: int = 0,
    govt_fee_paise: int = 0,
    notes: Optional[str] = None,
) -> Enrollment:
    learner = db.get(Learner, learner_id)
    if not learner:
        raise OfficeError(404, "LEARNER_NOT_FOUND", f"Learner '{learner_id}' not found.")

    course = db.execute(select(Course).where(Course.code == course_code.upper())).scalar_one_or_none()
    if not course:
        raise OfficeError(404, "COURSE_NOT_FOUND", f"Course '{course_code}' not found.")
    if not course.is_active:
        raise OfficeError(422, "COURSE_INACTIVE", f"Course '{course.code}' is inactive.")

    if course.requires_existing_licence and not (existing_licence_confirmed or learner.has_dl):
        raise OfficeError(
            422,
            "EXISTING_LICENCE_REQUIRED",
            f"Course '{course.code}' requires an existing valid driving licence confirmation.",
        )

    if existing_licence_confirmed and course.requires_existing_licence:
        learner.has_dl = True

    enr = Enrollment(
        id=generate_next_enrollment_id(db),
        learner_id=learner.id,
        course_id=course.id,
        source_enquiry_id=source_enquiry_id,
        course_code=course.code,
        course_name_snapshot=course.name,
        vehicle_type=course.vehicle_type,
        price_paise_snapshot=course.price_paise,
        included_lessons=course.included_lessons,
        duration_min=course.duration_min,
        simulator_count=course.simulator_count,
        extra_price_paise=course.extra_price_paise,
        includes_home_pickup_snapshot=course.includes_home_pickup,
        includes_theory_snapshot=course.includes_theory,
        includes_licence_assistance_snapshot=course.includes_licence_assistance,
        includes_rto_booking_snapshot=course.includes_rto_booking,
        includes_test_car_snapshot=course.includes_test_car,
        payment_plan=payment_plan,
        status="active",
        enrolled_on=enrolled_on,
        notes=notes,
    )
    db.add(enr)
    db.flush()

    # Keep Enquiries table in sync when enrolled directly from the Enrollments page
    if source_enquiry_id is None:
        open_enq = db.execute(
            select(Enquiry)
            .where(Enquiry.learner_id == learner.id, Enquiry.stage != "converted")
            .order_by(Enquiry.created_at.desc())
        ).scalars().first()
        if open_enq:
            old_stage = open_enq.stage
            open_enq.stage = "converted"
            open_enq.converted_enrollment_id = enr.id
            enr.source_enquiry_id = open_enq.id
            db.add(EnquiryEvent(
                id=new_id("EV"),
                enquiry_id=open_enq.id,
                event_type="converted",
                from_stage=old_stage,
                to_stage="converted",
                note=f"Converted via Enrollment {enr.id} ({enr.course_code})",
                actor_user_id="U_STAFF",
            ))
            db.flush()

    if create_invoice and not course.is_pay_per_lesson:
        # Guard against generating duplicate base course invoices for the same enrollment
        existing_base = db.execute(
            select(InvoiceItem)
            .join(Invoice, Invoice.id == InvoiceItem.invoice_id)
            .where(
                Invoice.enrollment_id == enr.id,
                Invoice.status != "void",
                InvoiceItem.category == "course",
            )
        ).scalar_one_or_none()
        if not existing_base:
            settings = get_or_create_settings(db)
            inv = Invoice(
                id=new_id("INV"),
                invoice_number=generate_invoice_number(db, enrolled_on),
                learner_id=learner.id,
                enrollment_id=enr.id,
                issue_date=enrolled_on,
                due_date=enrolled_on + timedelta(days=30),
                discount_paise=discount_paise,
                gst_rate_bps=settings.gst_rate_bps,
                gst_inclusive=settings.gst_inclusive,
                notes=f"Auto-generated on enrollment {enr.id} ({course.code})",
            )
            db.add(inv)
            db.flush()

            course_item = InvoiceItem(
                id=new_id("ITM"),
                invoice_id=inv.id,
                category="course",
                description=f"{course.name} ({course.code}) — {course.included_lessons} lessons × {course.duration_min} min",
                quantity=1,
                unit_price_paise=course.price_paise,
                amount_paise=course.price_paise,
                is_govt_fee=False,
                is_taxable=True,
                course_code_ref=course.code,
            )
            db.add(course_item)

            if govt_fee_paise > 0:
                govt_item = InvoiceItem(
                    id=new_id("ITM"),
                    invoice_id=inv.id,
                    category="govt_fee",
                    description="Government RTO Licence / Test Fee (Pass-through)",
                    quantity=1,
                    unit_price_paise=govt_fee_paise,
                    amount_paise=govt_fee_paise,
                    is_govt_fee=True,
                    is_taxable=False,
                )
                db.add(govt_item)

            recalculate_invoice(db, inv)

    return enr


# --- Charge Sync from Rutraj's Completed Extra / Refresher Lessons ---
def sync_lesson_charges(
    db: Session,
    peer: PeerAdapter,
    *,
    learner_id: Optional[str] = None,
    from_date: Optional[date] = None,
    to_date: Optional[date] = None,
) -> ChargeSyncResult:
    try:
        lessons = peer.get_lessons(learner_id=learner_id, from_date=from_date, to_date=to_date)
    except PeerAdapterError as exc:
        return ChargeSyncResult(
            scanned_lessons=0,
            imported_count=0,
            skipped_duplicates=0,
            skipped_non_billable=0,
            peer_error=str(exc),
        )

    settings = get_or_create_settings(db)
    imported_items: list[dict[str, Any]] = []
    skipped_duplicates = 0
    skipped_non_billable = 0

    for l in lessons:
        kind = str(l.get("kind", "")).lower()
        status = str(l.get("status", "")).lower()
        lesson_id = str(l.get("id", ""))
        lid = str(l.get("learnerId", ""))
        enr_id = l.get("enrollmentId")

        # Only completed extra and refresher lessons are billable
        if status != "completed" or kind not in {"extra", "refresher"}:
            skipped_non_billable += 1
            continue

        # Ensure learner exists in office DB
        learner = db.get(Learner, lid)
        if not learner:
            skipped_non_billable += 1
            continue

        # Idempotent uniqueness check by source_lesson_id
        existing = db.execute(
            select(InvoiceItem).where(InvoiceItem.source_lesson_id == lesson_id)
        ).scalar_one_or_none()
        if existing:
            skipped_duplicates += 1
            continue

        charge_paise = int(l.get("chargePaise") or 0)
        if charge_paise <= 0:
            charge_paise = 70000 if kind == "refresher" else settings.extra_lesson_price_paise

        # Attach to learner's latest active invoice for that enrollment, or create a new invoice
        inv = None
        if enr_id:
            inv = db.execute(
                select(Invoice)
                .where(Invoice.learner_id == lid, Invoice.enrollment_id == enr_id, Invoice.status != "void")
                .order_by(Invoice.created_at.desc())
            ).scalars().first()
        if not inv:
            lesson_day = date.fromisoformat(str(l["start"])[:10]) if l.get("start") else get_settings().demo_date
            inv = Invoice(
                id=new_id("INV"),
                invoice_number=generate_invoice_number(db, lesson_day),
                learner_id=lid,
                enrollment_id=enr_id if (enr_id and db.get(Enrollment, enr_id)) else None,
                issue_date=lesson_day,
                due_date=lesson_day + timedelta(days=15),
                gst_rate_bps=settings.gst_rate_bps,
                gst_inclusive=settings.gst_inclusive,
                notes=f"Auto-created for {kind} lesson charges",
            )
            db.add(inv)
            db.flush()

        category = "refresher" if kind == "refresher" else "extra_lesson"
        desc = f"{kind.capitalize()} lesson ({lesson_id}) — {l.get('actualMinutes', 0)} min"
        item = InvoiceItem(
            id=new_id("ITM"),
            invoice_id=inv.id,
            category=category,
            description=desc,
            quantity=1,
            unit_price_paise=charge_paise,
            amount_paise=charge_paise,
            is_govt_fee=False,
            is_taxable=True,
            source_lesson_id=lesson_id,
        )
        db.add(item)
        recalculate_invoice(db, inv)
        imported_items.append({
            "lessonId": lesson_id,
            "invoiceId": inv.id,
            "learnerId": lid,
            "category": category,
            "amountPaise": charge_paise,
        })

    db.commit()
    return ChargeSyncResult(
        scanned_lessons=len(lessons),
        imported_count=len(imported_items),
        skipped_duplicates=skipped_duplicates,
        skipped_non_billable=skipped_non_billable,
        imported_items=imported_items,
    )


# --- Instructor Payroll Calculation ---
def calculate_payroll(
    peer: PeerAdapter,
    *,
    from_date: date,
    to_date: date,
) -> PayrollReportOut:
    peer_error: Optional[str] = None
    try:
        instructors = peer.get_instructors()
        lessons = peer.get_lessons(from_date=from_date, to_date=to_date)
    except PeerAdapterError as exc:
        return PayrollReportOut(
            from_date=from_date,
            to_date=to_date,
            total_minutes=0,
            total_hours=0.0,
            total_earnings_paise=0,
            instructors=[],
            peer_source=peer.source_name,
            peer_error=str(exc),
        )

    inst_map = {str(i["id"]): i for i in instructors}
    by_inst: dict[str, dict[str, Any]] = {}
    for iid, info in inst_map.items():
        by_inst[iid] = {
            "instructor_id": iid,
            "instructor_name": info.get("name", iid),
            "hourly_rate_paise": int(info.get("hourlyRatePaise", 0)),
            "completed_lesson_count": 0,
            "excluded_lesson_count": 0,
            "total_actual_minutes": 0,
            "lessons": [],
        }

    for l in lessons:
        iid = str(l.get("instructorId", ""))
        if not iid:
            continue
        if iid not in by_inst:
            by_inst[iid] = {
                "instructor_id": iid,
                "instructor_name": iid,
                "hourly_rate_paise": 20000,
                "completed_lesson_count": 0,
                "excluded_lesson_count": 0,
                "total_actual_minutes": 0,
                "lessons": [],
            }
        bucket = by_inst[iid]
        status = str(l.get("status", "")).lower()
        kind = str(l.get("kind", "")).lower()
        actual_min = int(l.get("actualMinutes") or 0)

        # Exclude cancelled lessons, late cancellations, and non-teaching RTO reservations
        is_teaching = status == "completed" and kind != "rto" and actual_min > 0
        if is_teaching:
            bucket["completed_lesson_count"] += 1
            bucket["total_actual_minutes"] += actual_min
            lesson_pay = round_paise(Decimal(actual_min) * Decimal(bucket["hourly_rate_paise"]) / Decimal(60))
            bucket["lessons"].append({
                "id": l.get("id"),
                "date": str(l.get("start", ""))[:10],
                "kind": kind,
                "learnerId": l.get("learnerId"),
                "actualMinutes": actual_min,
                "earningsPaise": lesson_pay,
            })
        else:
            bucket["excluded_lesson_count"] += 1

    rows: list[InstructorPayrollRow] = []
    grand_min = 0
    grand_pay = 0
    for bucket in sorted(by_inst.values(), key=lambda x: x["instructor_id"]):
        mins = bucket["total_actual_minutes"]
        rate = bucket["hourly_rate_paise"]
        earnings = round_paise(Decimal(mins) * Decimal(rate) / Decimal(60))
        grand_min += mins
        grand_pay += earnings
        rows.append(
            InstructorPayrollRow(
                instructor_id=bucket["instructor_id"],
                instructor_name=bucket["instructor_name"],
                hourly_rate_paise=rate,
                completed_lesson_count=bucket["completed_lesson_count"],
                excluded_lesson_count=bucket["excluded_lesson_count"],
                total_actual_minutes=mins,
                total_hours=round(mins / 60.0, 2),
                earnings_paise=earnings,
                lessons=bucket["lessons"],
            )
        )

    return PayrollReportOut(
        from_date=from_date,
        to_date=to_date,
        total_minutes=grand_min,
        total_hours=round(grand_min / 60.0, 2),
        total_earnings_paise=grand_pay,
        instructors=rows,
        peer_source=peer.source_name,
        peer_error=peer_error,
    )


# --- Owner Analytics Report ---
def build_owner_report(
    db: Session,
    peer: PeerAdapter,
    *,
    period: str,
    from_date: date,
    to_date: date,
) -> OwnerReportOut:
    # Enquiries & Conversion
    enquiries = db.execute(
        select(Enquiry).where(Enquiry.enquiry_date >= from_date, Enquiry.enquiry_date <= to_date)
    ).scalars().all()
    total_enquiries = len(enquiries)
    converted_enquiries = sum(1 for e in enquiries if e.stage == "converted")
    conversion_rate = round((converted_enquiries / total_enquiries) * 100.0, 1) if total_enquiries > 0 else None

    # Learners & Enrollments
    active_learners = db.execute(
        select(func.count(func.distinct(Enrollment.learner_id))).where(Enrollment.status == "active")
    ).scalar_one()
    new_enrollments = db.execute(
        select(func.count()).select_from(Enrollment).where(
            Enrollment.enrolled_on >= from_date,
            Enrollment.enrolled_on <= to_date,
        )
    ).scalar_one()

    # Invoices in period
    invoices = db.execute(
        select(Invoice).where(
            Invoice.issue_date >= from_date,
            Invoice.issue_date <= to_date,
            Invoice.status != "void",
        )
    ).scalars().all()
    total_billed = sum(i.total_paise for i in invoices)
    govt_fee_pass_through = sum(i.govt_fee_paise for i in invoices)
    gst_billed = sum(i.gst_paise for i in invoices)
    school_income_billed = total_billed - govt_fee_pass_through

    # Collected payments in period (by received_at date)
    start_dt = datetime.combine(from_date, datetime.min.time(), tzinfo=timezone.utc)
    end_dt = datetime.combine(to_date + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
    payments = db.execute(
        select(Payment).where(Payment.received_at >= start_dt, Payment.received_at < end_dt)
    ).scalars().all()
    total_collected = sum(p.amount_paise for p in payments)

    # All-time unpaid balances across non-void invoices
    unpaid_invs = db.execute(
        select(Invoice).where(Invoice.status.in_(["unpaid", "partial"]), Invoice.due_paise > 0)
    ).scalars().all()
    outstanding_balance = sum(i.due_paise for i in unpaid_invs)

    unpaid_by_learner: dict[str, dict[str, Any]] = {}
    for inv in unpaid_invs:
        if inv.learner_id not in unpaid_by_learner:
            learner = db.get(Learner, inv.learner_id)
            unpaid_by_learner[inv.learner_id] = {
                "learnerId": inv.learner_id,
                "learnerName": learner.name if learner else inv.learner_id,
                "phone": learner.phone if learner else "",
                "duePaise": 0,
                "invoiceCount": 0,
            }
        unpaid_by_learner[inv.learner_id]["duePaise"] += inv.due_paise
        unpaid_by_learner[inv.learner_id]["invoiceCount"] += 1

    # Income by course & category (excluding govt pass-throughs from school income)
    course_income: dict[str, int] = {}
    category_income: dict[str, int] = {}
    inv_map = {i.id: i for i in invoices}
    if inv_map:
        items = db.execute(
            select(InvoiceItem).where(InvoiceItem.invoice_id.in_(list(inv_map.keys())))
        ).scalars().all()
        for item in items:
            if item.is_govt_fee:
                continue
            category_income[item.category] = category_income.get(item.category, 0) + item.amount_paise
            code = item.course_code_ref
            if not code:
                enr_id = inv_map[item.invoice_id].enrollment_id
                if enr_id:
                    enr = db.get(Enrollment, enr_id)
                    code = enr.course_code if enr else "OTHER"
                else:
                    code = "OTHER"
            course_income[code] = course_income.get(code, 0) + item.amount_paise

    # Peer data: Payroll, Fleet Costs, Driving Test Attempts
    peer_errors: dict[str, str] = {}

    payroll = calculate_payroll(peer, from_date=from_date, to_date=to_date)
    if payroll.peer_error:
        peer_errors["payroll"] = payroll.peer_error

    fleet_costs: list[dict[str, Any]] = []
    fleet_total = 0
    fleet_breakdowns = 0
    try:
        raw_fleet = peer.get_fleet_costs(from_date=from_date, to_date=to_date)
        for v in raw_fleet:
            total_v = int(v.get("fuelPaise", 0)) + int(v.get("servicePaise", 0)) + int(v.get("otherPaise", 0))
            b_cnt = int(v.get("breakdownCount", 0))
            fleet_total += total_v
            fleet_breakdowns += b_cnt
            fleet_costs.append({
                "vehicleId": v.get("vehicleId"),
                "fuelPaise": int(v.get("fuelPaise", 0)),
                "servicePaise": int(v.get("servicePaise", 0)),
                "otherPaise": int(v.get("otherPaise", 0)),
                "totalPaise": total_v,
                "breakdownCount": b_cnt,
            })
    except PeerAdapterError as exc:
        peer_errors["fleetCosts"] = str(exc)

    first_attempt_total = 0
    first_attempt_passed = 0
    try:
        attempts = peer.get_driving_attempts(from_date=from_date, to_date=to_date)
        for a in attempts:
            if int(a.get("attemptNo", 0)) == 1 and str(a.get("result", "")).lower() in {"pass", "fail"}:
                first_attempt_total += 1
                if str(a.get("result", "")).lower() == "pass":
                    first_attempt_passed += 1
    except PeerAdapterError as exc:
        peer_errors["drivingAttempts"] = str(exc)

    first_try_rate = (
        round((first_attempt_passed / first_attempt_total) * 100.0, 1)
        if first_attempt_total > 0
        else None
    )

    return OwnerReportOut(
        period=period,
        from_date=from_date,
        to_date=to_date,
        total_enquiries=total_enquiries,
        converted_enquiries=converted_enquiries,
        conversion_rate_percent=conversion_rate,
        active_learners=active_learners,
        new_enrollments=new_enrollments,
        total_billed_paise=total_billed,
        school_income_billed_paise=school_income_billed,
        total_collected_paise=total_collected,
        govt_fee_pass_through_paise=govt_fee_pass_through,
        outstanding_balance_paise=outstanding_balance,
        gst_billed_paise=gst_billed,
        income_by_course=[{"courseCode": k, "amountPaise": v} for k, v in sorted(course_income.items())],
        income_by_category=[{"category": k, "amountPaise": v} for k, v in sorted(category_income.items())],
        unpaid_learners=sorted(unpaid_by_learner.values(), key=lambda x: -x["duePaise"]),
        instructor_payroll_paise=payroll.total_earnings_paise,
        fleet_running_costs_paise=fleet_total,
        fleet_breakdown_count=fleet_breakdowns,
        fleet_costs_by_vehicle=fleet_costs,
        first_attempt_total=first_attempt_total,
        first_attempt_passed=first_attempt_passed,
        first_attempt_pass_rate_percent=first_try_rate,
        peer_errors=peer_errors,
        peer_source=peer.source_name,
    )
