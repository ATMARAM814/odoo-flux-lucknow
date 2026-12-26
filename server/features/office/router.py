"""FastAPI router for the FirstGear Office module (/api/v1/office/*)."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import os
from pathlib import Path
import re
from typing import Any, Optional
import uuid

import httpx
from fastapi import APIRouter, Depends, File, Form, Header, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .adapters import PeerAdapter, PeerAdapterError, get_peer_adapter
from .auth import DEMO_USERS, UserContext, get_current_user, require_roles
from .config import get_settings
from .db import get_db
from .errors import OfficeError
from .models import (
    Course,
    Document,
    Enquiry,
    EnquiryEvent,
    Enrollment,
    Invoice,
    InvoiceItem,
    Learner,
    ParentLink,
    Payment,
)
from .schemas import (
    BalanceOut,
    ChargeSyncRequest,
    ChargeSyncResult,
    ConvertEnquiryRequest,
    CourseCreate,
    CourseOut,
    CourseUpdate,
    DocumentOut,
    DocumentVerifyRequest,
    EnquiryCreate,
    EnquiryOut,
    EnquiryTrialRequest,
    EnquiryUpdate,
    EnrollmentCreate,
    EnrollmentOut,
    InvoiceCreate,
    InvoiceItemCreate,
    InvoiceOut,
    LearnerCreate,
    LearnerOut,
    LearnerUpdate,
    OfficeSettingsOut,
    OfficeSettingsUpdate,
    OwnerReportOut,
    ParentLinkCreate,
    ParentLinkOut,
    ParentLinkRequestCreate,
    ParentSearchOut,
    PaymentCreate,
    PaymentOut,
    PayrollReportOut,
    SignatureCreate,
)
from .services import (
    build_owner_report,
    calculate_payroll,
    create_enrollment_with_snapshot,
    document_to_out,
    enquiry_to_out,
    enrollment_to_out,
    generate_invoice_number,
    generate_next_learner_id,
    generate_receipt_number,
    get_idempotent_response,
    get_or_create_settings,
    invoice_to_out,
    learner_to_out,
    new_id,
    recalculate_invoice,
    refresh_learner_document_status,
    store_idempotent_response,
    sync_lesson_charges,
)

router = APIRouter(prefix="/api/v1/office", tags=["office"])

from .razorpay_router import razorpay_router  # noqa: E402
router.include_router(razorpay_router)

from .payroll_router import payroll_router  # noqa: E402
router.include_router(payroll_router)

ALLOWED_UPLOAD_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".pdf"}
IST = timezone(timedelta(hours=5, minutes=30))


def today_ist() -> date:
    """Return today's calendar date in Asia/Kolkata (+05:30)."""
    return datetime.now(IST).date()


def _can_access_learner(db: Session, user: UserContext, learner_id: str) -> bool:
    if user.is_office_staff:
        return True
    if user.role == "instructor":
        return True
    if user.role == "learner" and user.learner_id == learner_id:
        return True
    if user.role == "parent":
        link = db.execute(
            select(ParentLink).where(
                ParentLink.parent_user_id == user.user_id,
                ParentLink.learner_id == learner_id,
                ParentLink.verified.is_(True),
            )
        ).scalar_one_or_none()
        return link is not None
    return False


def _ensure_learner_access(db: Session, user: UserContext, learner_id: str) -> None:
    if not _can_access_learner(db, user, learner_id):
        raise OfficeError(403, "FORBIDDEN", f"You are not authorized to access learner '{learner_id}'.")


def _safe_filename(name: str) -> str:
    base = Path(name or "document").name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base)
    return cleaned[:120] or "document"


def _resolve_date_range(period: str, from_date: Optional[date], to_date: Optional[date]) -> tuple[date, date]:
    today = get_settings().demo_date
    if from_date and to_date:
        if from_date > to_date:
            raise OfficeError(422, "INVALID_DATE_RANGE", "'from' date cannot be after 'to' date.")
        return from_date, to_date
    p = period.lower()
    if p == "today":
        return today, today
    if p == "week":
        start = today - timedelta(days=6)
        return start, today
    if p == "month":
        start = today.replace(day=1)
        return start, today
    # custom fallback
    return from_date or today.replace(day=1), to_date or today


# --- Health & Dev Session ---
@router.get("/status")
def office_status() -> dict[str, Any]:
    return {
        "module": "office",
        "owner": "office",
        "status": "active",
        "branch": "feat/office-v2",
    }


@router.get("/health")
def health_check() -> dict[str, Any]:
    cfg = get_settings()
    return {"status": "ok", "domain": "office", "mockPeers": cfg.mock_peers, "demoDate": cfg.demo_date.isoformat()}


@router.get("/me")
def get_me(user: UserContext = Depends(get_current_user)) -> dict[str, Any]:
    return {
        "userId": user.user_id,
        "role": user.role,
        "learnerId": user.learner_id,
        "instructorId": user.instructor_id,
        "displayName": user.display_name,
    }


@router.get("/demo-users")
def list_demo_users() -> list[dict[str, Any]]:
    return [
        {
            "userId": u.user_id,
            "role": u.role,
            "learnerId": u.learner_id,
            "instructorId": u.instructor_id,
            "displayName": u.display_name,
        }
        for u in DEMO_USERS.values()
    ]


# --- Settings ---
@router.get("/settings", response_model=OfficeSettingsOut)
def read_settings(
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
):
    return get_or_create_settings(db)


@router.patch("/settings", response_model=OfficeSettingsOut)
def update_settings(
    payload: OfficeSettingsUpdate,
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
):
    row = get_or_create_settings(db)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(row, k, v)
    db.commit()
    db.refresh(row)
    return row


# --- Module 1: Enquiries & CRM ---
@router.get("/enquiries", response_model=list[EnquiryOut])
def list_enquiries(
    q: Optional[str] = None,
    stage: Optional[str] = None,
    source: Optional[str] = None,
    vehicle_type: Optional[str] = Query(default=None, alias="vehicleType"),
    sort: str = Query(default="newest"),
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
):
    stmt = select(Enquiry)
    if stage:
        stmt = stmt.where(Enquiry.stage == stage)
    if source:
        stmt = stmt.where(Enquiry.source == source)
    if vehicle_type:
        stmt = stmt.where(Enquiry.preferred_vehicle_type == vehicle_type)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Enquiry.student_name.ilike(like),
                Enquiry.phone.ilike(like),
                Enquiry.id.ilike(like),
                Enquiry.learner_id.ilike(like),
            )
        )
    if sort == "followUp":
        stmt = stmt.order_by(Enquiry.follow_up_date.asc().nullslast(), Enquiry.created_at.desc())
    elif sort == "oldest":
        stmt = stmt.order_by(Enquiry.created_at.asc())
    else:
        stmt = stmt.order_by(Enquiry.created_at.desc())

    rows = db.execute(stmt).scalars().all()
    return [enquiry_to_out(db, r) for r in rows]


@router.post("/enquiries", response_model=EnquiryOut, status_code=201)
def create_enquiry(
    payload: EnquiryCreate,
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin", "staff"})),
):
    enq_date = payload.enquiry_date or today_ist()
    if payload.follow_up_date is not None and payload.follow_up_date < today_ist():
        raise OfficeError(
            422,
            "INVALID_FOLLOW_UP_DATE",
            "Follow-up date must be today or a future date.",
        )
    learner_id: Optional[str] = None

    if payload.create_learner:
        learner_id = generate_next_learner_id(db)
        learner = Learner(
            id=learner_id,
            name=payload.student_name.strip(),
            age=payload.age,
            phone=payload.phone.strip(),
            email=payload.email,
            address=payload.address,
            pickup_location=payload.pickup_location,
            preferred_time=payload.preferred_lesson_time,
            preferred_vehicle_type=payload.preferred_vehicle_type,
            instructor_preference=payload.instructor_preference,
            has_ll=payload.has_ll,
            notes=payload.notes,
        )
        db.add(learner)
        db.flush()

    initial_stage = "trial_requested" if payload.trial_required else "new"
    enq = Enquiry(
        id=new_id("ENQ"),
        learner_id=learner_id,
        source=payload.source,
        stage=initial_stage,
        student_name=payload.student_name.strip(),
        age=payload.age,
        phone=payload.phone.strip(),
        email=payload.email,
        address=payload.address,
        preferred_vehicle_type=payload.preferred_vehicle_type,
        has_ll=payload.has_ll,
        ll_status=payload.ll_status or ("Issued" if payload.has_ll else "None"),
        preferred_lesson_time=payload.preferred_lesson_time,
        pickup_location=payload.pickup_location,
        instructor_preference=payload.instructor_preference,
        trial_required=payload.trial_required,
        follow_up_date=payload.follow_up_date,
        enquiry_date=enq_date,
        notes=payload.notes,
    )
    db.add(enq)
    db.flush()
    db.add(EnquiryEvent(
        id=new_id("EV"),
        enquiry_id=enq.id,
        event_type="created",
        to_stage=initial_stage,
        note=f"Enquiry created via {payload.source}" + (f" (learner {learner_id})" if learner_id else ""),
        actor_user_id=user.user_id,
    ))
    db.commit()
    db.refresh(enq)
    return enquiry_to_out(db, enq)


@router.get("/enquiries/{enquiry_id}", response_model=EnquiryOut)
def get_enquiry(
    enquiry_id: str,
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
):
    enq = db.get(Enquiry, enquiry_id)
    if not enq:
        raise OfficeError(404, "ENQUIRY_NOT_FOUND", f"Enquiry '{enquiry_id}' not found.")
    return enquiry_to_out(db, enq)


@router.patch("/enquiries/{enquiry_id}", response_model=EnquiryOut)
def update_enquiry(
    enquiry_id: str,
    payload: EnquiryUpdate,
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin", "staff"})),
):
    enq = db.get(Enquiry, enquiry_id)
    if not enq:
        raise OfficeError(404, "ENQUIRY_NOT_FOUND", f"Enquiry '{enquiry_id}' not found.")

    old_stage = enq.stage
    updates = payload.model_dump(exclude_unset=True)
    # Preserve historical overdue follow-ups unless staff actively changes the date to a new past date
    if "follow_up_date" in updates and updates["follow_up_date"] is not None:
        if updates["follow_up_date"] != enq.follow_up_date and updates["follow_up_date"] < today_ist():
            raise OfficeError(
                422,
                "INVALID_FOLLOW_UP_DATE",
                "Follow-up date must be today or a future date.",
            )
    for k, v in updates.items():
        setattr(enq, k, v)

    if "stage" in updates and updates["stage"] != old_stage:
        db.add(EnquiryEvent(
            id=new_id("EV"),
            enquiry_id=enq.id,
            event_type="stage_changed",
            from_stage=old_stage,
            to_stage=enq.stage,
            note=updates.get("trial_notes") or updates.get("notes") or f"Moved from {old_stage} to {enq.stage}",
            actor_user_id=user.user_id,
        ))
    elif updates:
        db.add(EnquiryEvent(
            id=new_id("EV"),
            enquiry_id=enq.id,
            event_type="updated",
            from_stage=old_stage,
            to_stage=enq.stage,
            note="Enquiry details updated",
            actor_user_id=user.user_id,
        ))

    db.commit()
    db.refresh(enq)
    return enquiry_to_out(db, enq)


@router.post("/enquiries/{enquiry_id}/request-trial")
def request_trial_for_enquiry(
    enquiry_id: str,
    payload: EnquiryTrialRequest,
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin", "staff"})),
    peer: PeerAdapter = Depends(get_peer_adapter),
):
    enq = db.get(Enquiry, enquiry_id)
    if not enq:
        raise OfficeError(404, "ENQUIRY_NOT_FOUND", f"Enquiry '{enquiry_id}' not found.")

    if not enq.learner_id:
        lid = generate_next_learner_id(db)
        db.add(Learner(
            id=lid,
            name=enq.student_name,
            age=enq.age,
            phone=enq.phone,
            email=enq.email,
            address=enq.address,
            pickup_location=payload.pickup or enq.pickup_location,
            preferred_time=enq.preferred_lesson_time,
            preferred_vehicle_type=enq.preferred_vehicle_type,
            instructor_preference=enq.instructor_preference,
            has_ll=enq.has_ll,
        ))
        enq.learner_id = lid
        db.flush()

    booking_payload = {
        "learnerId": enq.learner_id,
        "enrollmentId": None,
        "kind": "trial",
        "start": payload.start.isoformat(),
        "end": payload.end.isoformat(),
        "vehicleId": payload.vehicle_id,
        "instructorId": payload.instructor_id,
        "pickup": payload.pickup or enq.pickup_location,
    }
    try:
        booking = peer.request_trial_booking(booking_payload)
    except PeerAdapterError as exc:
        raise OfficeError(502, "PEER_BOOKING_FAILED", str(exc))

    old_stage = enq.stage
    enq.trial_required = True
    enq.trial_booking_id = str(booking.get("id"))
    enq.stage = "trial_requested"
    if payload.notes:
        enq.trial_notes = payload.notes
    db.add(EnquiryEvent(
        id=new_id("EV"),
        enquiry_id=enq.id,
        event_type="trial_booked",
        from_stage=old_stage,
        to_stage="trial_requested",
        note=f"Trial lesson requested (booking {enq.trial_booking_id})",
        actor_user_id=user.user_id,
    ))
    db.commit()
    db.refresh(enq)

    # Auto-provision a real Student Portal login account when a trial lesson is scheduled
    student_account = _ensure_student_account(
        learner_id=enq.learner_id,
        student_name=enq.student_name,
        email=enq.email,
        phone=enq.phone,
    )

    return {"enquiry": enquiry_to_out(db, enq), "booking": booking, "studentAccount": student_account}


def _ensure_student_account(
    *,
    learner_id: str,
    student_name: str,
    email: Optional[str],
    phone: str,
) -> Optional[dict[str, Any]]:
    """Create a Student Portal login account if one does not already exist for learner_id.

    - Reuses an existing account for the same learner without resetting password.
    - Uses temp password '1234' ONLY in non-production demo mode; generates a random
      secure password in production.
    - Never links an email belonging to an unrelated user.
    """
    import os
    import re
    import secrets

    try:
        from app.core.database import SessionLocal as CoreSessionLocal
        from app.core.models import User as CoreUser
        from app.core.security import hash_password
    except Exception:
        # Standalone office tests without core auth DB mounted
        return None

    is_prod = os.getenv("APP_ENV", "development").strip().lower() == "production"
    first_name = re.sub(r"[^a-z0-9]", "", (student_name or "student").strip().split()[0].lower()) or "student"
    login_email = (email or "").strip().lower() or f"{first_name}.{learner_id.lower()}@firstgear.in"

    with CoreSessionLocal() as core_db:
        existing_for_learner = core_db.query(CoreUser).filter(CoreUser.learner_id == learner_id).first()
        if existing_for_learner:
            return {
                "email": existing_for_learner.email,
                "username": existing_for_learner.email,
                "learnerId": learner_id,
                "created": False,
                "temporaryPassword": None,
            }

        existing_by_email = core_db.query(CoreUser).filter(CoreUser.email == login_email).first()
        if existing_by_email:
            raise OfficeError(
                409,
                "EMAIL_ALREADY_IN_USE",
                f"Email '{login_email}' is already registered to another user account.",
            )

        temp_password = secrets.token_urlsafe(10) if is_prod else "1234"
        new_user = CoreUser(
            id=f"U-{learner_id}",
            email=login_email,
            name=student_name.strip(),
            role="learner",
            password_hash=hash_password(temp_password),
            phone=phone,
            learner_id=learner_id,
            instructor_id=None,
            linked_learner_ids=None,
        )
        core_db.add(new_user)
        core_db.commit()
        return {
            "email": login_email,
            "username": login_email,
            "learnerId": learner_id,
            "created": True,
            "temporaryPassword": temp_password,
            "demoMode": not is_prod,
        }


@router.post("/enquiries/{enquiry_id}/convert", response_model=EnrollmentOut, status_code=201)
def convert_enquiry_to_enrollment(
    enquiry_id: str,
    payload: ConvertEnquiryRequest,
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin", "staff"})),
):
    enq = db.get(Enquiry, enquiry_id)
    if not enq:
        raise OfficeError(404, "ENQUIRY_NOT_FOUND", f"Enquiry '{enquiry_id}' not found.")
    if enq.stage == "converted" and enq.converted_enrollment_id:
        existing = db.get(Enrollment, enq.converted_enrollment_id)
        if existing:
            return enrollment_to_out(existing)

    # Reuse existing learner ID so there is never duplicate entry
    if not enq.learner_id:
        lid = generate_next_learner_id(db)
        db.add(Learner(
            id=lid,
            name=enq.student_name,
            age=enq.age,
            phone=enq.phone,
            email=enq.email,
            address=enq.address,
            pickup_location=enq.pickup_location,
            preferred_time=enq.preferred_lesson_time,
            preferred_vehicle_type=enq.preferred_vehicle_type,
            instructor_preference=enq.instructor_preference,
            has_ll=enq.has_ll,
            notes=enq.trial_notes or enq.notes,
        ))
        enq.learner_id = lid
        db.flush()

    enr = create_enrollment_with_snapshot(
        db,
        learner_id=enq.learner_id,
        course_code=payload.course_code,
        payment_plan=payload.payment_plan,
        enrolled_on=payload.enrolled_on or get_settings().demo_date,
        source_enquiry_id=enq.id,
        existing_licence_confirmed=payload.existing_licence_confirmed,
        create_invoice=payload.create_invoice,
        discount_paise=payload.discount_paise,
        govt_fee_paise=payload.govt_fee_paise,
        notes=payload.notes or enq.trial_notes,
    )

    old_stage = enq.stage
    enq.stage = "converted"
    enq.converted_enrollment_id = enr.id
    db.add(EnquiryEvent(
        id=new_id("EV"),
        enquiry_id=enq.id,
        event_type="converted",
        from_stage=old_stage,
        to_stage="converted",
        note=f"Converted to enrollment {enr.id} ({enr.course_code}) — original enquiry date {enq.enquiry_date.isoformat()} preserved.",
        actor_user_id=user.user_id,
    ))
    db.commit()
    db.refresh(enr)
    learner = db.get(Learner, enr.learner_id)
    if learner:
        _ensure_student_account(
            learner_id=learner.id,
            student_name=learner.name,
            email=learner.email,
            phone=learner.phone,
        )
    return enrollment_to_out(enr)


# --- Module 2: Learners / Students & Parent Links ---
@router.get("/learners", response_model=list[LearnerOut])
def list_learners(
    q: Optional[str] = None,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    stmt = select(Learner).order_by(Learner.id.asc())
    if user.role == "learner":
        stmt = stmt.where(Learner.id == user.learner_id)
    elif user.role == "parent":
        linked_ids = db.execute(
            select(ParentLink.learner_id).where(
                ParentLink.parent_user_id == user.user_id,
                ParentLink.verified.is_(True),
            )
        ).scalars().all()
        if not linked_ids:
            return []
        stmt = stmt.where(Learner.id.in_(linked_ids))
    elif user.role in ("admin", "staff", "instructor"):
        try:
            from app.core.database import SessionLocal as CoreSessionLocal
            from app.core.models import User as CoreUser

            with CoreSessionLocal() as core_db:
                linked_learner_ids = [
                    r[0]
                    for r in core_db.query(CoreUser.learner_id)
                    .filter(CoreUser.role == "learner", CoreUser.learner_id.is_not(None))
                    .all()
                ]
            if linked_learner_ids:
                stmt = stmt.where(Learner.id.in_(linked_learner_ids))
            else:
                return []
        except Exception:
            pass

    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Learner.id.ilike(like),
                Learner.name.ilike(like),
                Learner.phone.ilike(like),
                Learner.email.ilike(like),
            )
        )
    rows = db.execute(stmt).scalars().all()
    return [learner_to_out(db, r) for r in rows]


@router.post("/learners", response_model=LearnerOut, status_code=201)
def create_learner(
    payload: LearnerCreate,
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
):
    lid = payload.id or generate_next_learner_id(db)
    if db.get(Learner, lid):
        raise OfficeError(409, "LEARNER_EXISTS", f"Learner '{lid}' already exists.")
    learner = Learner(id=lid, **payload.model_dump(exclude={"id"}))
    db.add(learner)
    db.commit()
    db.refresh(learner)
    return learner_to_out(db, learner)


@router.get("/learners/{learner_id}", response_model=LearnerOut)
def get_learner(
    learner_id: str,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    _ensure_learner_access(db, user, learner_id)
    learner = db.get(Learner, learner_id)
    if not learner:
        raise OfficeError(404, "LEARNER_NOT_FOUND", f"Learner '{learner_id}' not found.")
    return learner_to_out(db, learner)


@router.patch("/learners/{learner_id}", response_model=LearnerOut)
def update_learner(
    learner_id: str,
    payload: LearnerUpdate,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    learner = db.get(Learner, learner_id)
    if not learner:
        raise OfficeError(404, "LEARNER_NOT_FOUND", f"Learner '{learner_id}' not found.")

    if user.is_office_staff:
        updates = payload.model_dump(exclude_unset=True)
    elif user.role == "learner" and user.learner_id == learner_id:
        # Learners may ONLY update permitted personal contact/preference fields
        allowed_fields = {"email", "address", "pickup_location", "preferred_time", "instructor_preference"}
        updates = {k: v for k, v in payload.model_dump(exclude_unset=True).items() if k in allowed_fields}
    else:
        raise OfficeError(403, "FORBIDDEN", f"Not authorized to update learner '{learner_id}'.")

    for k, v in updates.items():
        setattr(learner, k, v)
    db.commit()
    db.refresh(learner)
    return learner_to_out(db, learner)


@router.get("/learners/{learner_id}/overview")
def get_learner_overview(
    learner_id: str,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
    peer: PeerAdapter = Depends(get_peer_adapter),
):
    _ensure_learner_access(db, user, learner_id)
    learner = db.get(Learner, learner_id)
    if not learner:
        raise OfficeError(404, "LEARNER_NOT_FOUND", f"Learner '{learner_id}' not found.")

    enrollments = db.execute(
        select(Enrollment).where(Enrollment.learner_id == learner_id).order_by(Enrollment.created_at.desc())
    ).scalars().all()
    documents = db.execute(
        select(Document).where(Document.learner_id == learner_id).order_by(Document.created_at.desc())
    ).scalars().all()
    invoices = db.execute(
        select(Invoice).where(Invoice.learner_id == learner_id).order_by(Invoice.created_at.desc())
    ).scalars().all()
    enquiries = db.execute(
        select(Enquiry).where(Enquiry.learner_id == learner_id).order_by(Enquiry.created_at.desc())
    ).scalars().all()
    parent_links = db.execute(
        select(ParentLink).where(ParentLink.learner_id == learner_id)
    ).scalars().all()

    peer_errors: dict[str, str] = {}
    lessons: list[dict[str, Any]] = []
    learning_summary: Optional[dict[str, Any]] = None

    try:
        lessons = peer.get_lessons(learner_id=learner_id)
    except PeerAdapterError as exc:
        peer_errors["lessons"] = str(exc)

    try:
        learning_summary = peer.get_learning_summary(learner_id)
    except PeerAdapterError as exc:
        peer_errors["learning"] = str(exc)

    return {
        "learner": learner_to_out(db, learner).model_dump(by_alias=True),
        "parentLinks": [ParentLinkOut.model_validate(p).model_dump(by_alias=True) for p in parent_links],
        "enrollments": [enrollment_to_out(e).model_dump(by_alias=True) for e in enrollments],
        "documents": [document_to_out(d).model_dump(by_alias=True) for d in documents],
        "invoices": [invoice_to_out(db, i).model_dump(by_alias=True) for i in invoices],
        "enquiries": [enquiry_to_out(db, e).model_dump(by_alias=True) for e in enquiries],
        "lessons": lessons,
        "learningSummary": learning_summary,
        "peerSource": peer.source_name,
        "peerErrors": peer_errors,
    }


def _sync_core_user_linked_learner(parent_user_id: str, learner_id: str, add: bool) -> None:
    """Keep app.core.models.User.linked_learner_ids synced so Support & Auth respect accepted links."""
    try:
        from app.core.database import SessionLocal as CoreSessionLocal
        from app.core.models import User as CoreUser
        cdb = CoreSessionLocal()
        try:
            u = cdb.get(CoreUser, parent_user_id)
            if not u:
                return
            current = [x.strip() for x in (u.linked_learner_ids or "").split(",") if x.strip()]
            if add and learner_id not in current:
                current.append(learner_id)
            elif not add and learner_id in current:
                current.remove(learner_id)
            u.linked_learner_ids = ",".join(current) if current else None
            cdb.commit()
        finally:
            cdb.close()
    except Exception:
        pass


def _enrich_parent_link(db: Session, link: ParentLink) -> ParentLinkOut:
    learner = db.get(Learner, link.learner_id)
    out = ParentLinkOut.model_validate(link)
    if learner:
        out.learner_name = learner.name
        out.learner_email = learner.email
        out.learner_phone = learner.phone
    return out


@router.get("/parents/search", response_model=list[ParentSearchOut])
def search_registered_parents(
    q: str = Query(default=""),
    user: UserContext = Depends(get_current_user),
):
    """Allow students and staff to search registered parent accounts by name, email, or phone."""
    if user.role not in ("learner", "staff", "admin"):
        raise OfficeError(403, "FORBIDDEN", "Not authorized to search parent accounts.")
    from app.core.database import SessionLocal as CoreSessionLocal
    from app.core.models import User as CoreUser
    cdb = CoreSessionLocal()
    try:
        stmt = select(CoreUser).where(CoreUser.role == "parent").order_by(CoreUser.name.asc())
        term = q.strip()
        if term:
            like = f"%{term}%"
            stmt = stmt.where(
                or_(
                    CoreUser.name.ilike(like),
                    CoreUser.email.ilike(like),
                    CoreUser.phone.ilike(like),
                )
            )
        rows = cdb.execute(stmt.limit(20)).scalars().all()
        return [
            ParentSearchOut(user_id=r.id, name=r.name, email=r.email, phone=r.phone)
            for r in rows
        ]
    finally:
        cdb.close()


@router.get("/parent-links", response_model=list[ParentLinkOut])
def list_parent_links(
    parent_user_id: Optional[str] = Query(default=None, alias="parentUserId"),
    learner_id: Optional[str] = Query(default=None, alias="learnerId"),
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    stmt = select(ParentLink).order_by(ParentLink.created_at.desc())
    if user.role == "parent":
        stmt = stmt.where(ParentLink.parent_user_id == user.user_id)
    elif user.role == "learner":
        if not user.learner_id:
            return []
        stmt = stmt.where(ParentLink.learner_id == user.learner_id)
    elif not user.is_office_staff:
        raise OfficeError(403, "FORBIDDEN", "Not authorized to query parent links.")
    if parent_user_id:
        stmt = stmt.where(ParentLink.parent_user_id == parent_user_id)
    if learner_id:
        stmt = stmt.where(ParentLink.learner_id == learner_id)
    links = db.execute(stmt).scalars().all()
    return [_enrich_parent_link(db, l) for l in links]


@router.post("/parent-links/request", response_model=ParentLinkOut, status_code=201)
def request_parent_link(
    payload: ParentLinkRequestCreate,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    """Allow a student to send a connection request to a registered parent account."""
    if user.role != "learner" or not user.learner_id:
        raise OfficeError(403, "FORBIDDEN", "Only students can send parent connection requests.")

    # Ensure a Learner row exists for newly self-registered students
    learner = db.get(Learner, user.learner_id)
    if not learner:
        from app.core.database import SessionLocal as CoreSessionLocal
        from app.core.models import User as CoreUser
        cdb = CoreSessionLocal()
        try:
            cu = cdb.get(CoreUser, user.user_id)
            learner = Learner(
                id=user.learner_id,
                name=(cu.name if cu else user.display_name) or user.learner_id,
                phone=(cu.phone if cu and cu.phone else "0000000000"),
                email=cu.email if cu else None,
                preferred_vehicle_type="car",
                document_status="pending",
            )
            db.add(learner)
            db.flush()
        finally:
            cdb.close()

    # Look up the target registered parent account
    from app.core.database import SessionLocal as CoreSessionLocal
    from app.core.models import User as CoreUser
    cdb = CoreSessionLocal()
    try:
        parent_user = cdb.get(CoreUser, payload.parent_user_id)
        if not parent_user or parent_user.role != "parent":
            raise OfficeError(404, "PARENT_NOT_FOUND", "Registered parent account not found.")
        p_name = parent_user.name
        p_phone = parent_user.phone
    finally:
        cdb.close()

    existing = db.execute(
        select(ParentLink).where(
            ParentLink.parent_user_id == payload.parent_user_id,
            ParentLink.learner_id == user.learner_id,
        )
    ).scalar_one_or_none()
    if existing:
        existing.parent_name = p_name
        existing.parent_phone = p_phone
        existing.relationship_label = payload.relationship_label or existing.relationship_label
        db.commit()
        db.refresh(existing)
        return _enrich_parent_link(db, existing)

    link = ParentLink(
        id=new_id("PL"),
        parent_user_id=payload.parent_user_id,
        learner_id=user.learner_id,
        parent_name=p_name,
        parent_phone=p_phone,
        relationship_label=payload.relationship_label or "Guardian",
        verified=False,
    )
    db.add(link)
    db.commit()
    db.refresh(link)
    return _enrich_parent_link(db, link)


@router.post("/parent-links/{link_id}/accept", response_model=ParentLinkOut)
def accept_parent_link(
    link_id: str,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    link = db.get(ParentLink, link_id)
    if not link:
        raise OfficeError(404, "LINK_NOT_FOUND", "Parent connection request not found.")
    if user.role == "parent":
        if link.parent_user_id != user.user_id:
            raise OfficeError(403, "FORBIDDEN", "Not authorized to accept this request.")
    elif not user.is_office_staff:
        raise OfficeError(403, "FORBIDDEN", "Not authorized to accept parent requests.")

    link.verified = True
    db.commit()
    db.refresh(link)
    _sync_core_user_linked_learner(link.parent_user_id, link.learner_id, add=True)
    return _enrich_parent_link(db, link)


@router.delete("/parent-links/{link_id}")
@router.post("/parent-links/{link_id}/reject")
def reject_parent_link(
    link_id: str,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    link = db.get(ParentLink, link_id)
    if not link:
        raise OfficeError(404, "LINK_NOT_FOUND", "Parent connection request not found.")
    if user.role == "parent":
        if link.parent_user_id != user.user_id:
            raise OfficeError(403, "FORBIDDEN", "Not authorized to decline this request.")
    elif user.role == "learner":
        if link.learner_id != user.learner_id:
            raise OfficeError(403, "FORBIDDEN", "Not authorized to cancel this request.")
    elif not user.is_office_staff:
        raise OfficeError(403, "FORBIDDEN", "Not authorized to remove parent link.")

    parent_uid = link.parent_user_id
    learner_id = link.learner_id
    db.delete(link)
    db.commit()
    _sync_core_user_linked_learner(parent_uid, learner_id, add=False)
    return {"status": "rejected", "id": link_id}


@router.post("/parent-links", response_model=ParentLinkOut, status_code=201)
def create_parent_link(
    payload: ParentLinkCreate,
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
):
    if not db.get(Learner, payload.learner_id):
        raise OfficeError(404, "LEARNER_NOT_FOUND", f"Learner '{payload.learner_id}' not found.")
    existing = db.execute(
        select(ParentLink).where(
            ParentLink.parent_user_id == payload.parent_user_id,
            ParentLink.learner_id == payload.learner_id,
        )
    ).scalar_one_or_none()
    if existing:
        existing.parent_name = payload.parent_name or existing.parent_name
        existing.parent_phone = payload.parent_phone or existing.parent_phone
        existing.relationship_label = payload.relationship_label
        existing.verified = payload.verified
        db.commit()
        db.refresh(existing)
        if existing.verified:
            _sync_core_user_linked_learner(existing.parent_user_id, existing.learner_id, add=True)
        return _enrich_parent_link(db, existing)

    link = ParentLink(id=new_id("PL"), **payload.model_dump())
    db.add(link)
    db.commit()
    db.refresh(link)
    if link.verified:
        _sync_core_user_linked_learner(link.parent_user_id, link.learner_id, add=True)
    return _enrich_parent_link(db, link)


# --- Module 3: Courses ---
@router.get("/courses", response_model=list[CourseOut])
def list_courses(
    active_only: bool = Query(default=False, alias="activeOnly"),
    db: Session = Depends(get_db),
    _: UserContext = Depends(get_current_user),
):
    stmt = select(Course).order_by(Course.price_paise.asc())
    if active_only:
        stmt = stmt.where(Course.is_active.is_(True))
    return db.execute(stmt).scalars().all()


@router.post("/courses", response_model=CourseOut, status_code=201)
def create_course(
    payload: CourseCreate,
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
):
    code = payload.code.strip().upper()
    if db.execute(select(Course).where(Course.code == code)).scalar_one_or_none():
        raise OfficeError(409, "COURSE_EXISTS", f"Course code '{code}' already exists.")
    course = Course(id=code, code=code, **payload.model_dump(exclude={"code"}))
    db.add(course)
    db.commit()
    db.refresh(course)
    return course


@router.patch("/courses/{course_id}", response_model=CourseOut)
def update_course(
    course_id: str,
    payload: CourseUpdate,
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
):
    course = db.get(Course, course_id) or db.execute(select(Course).where(Course.code == course_id.upper())).scalar_one_or_none()
    if not course:
        raise OfficeError(404, "COURSE_NOT_FOUND", f"Course '{course_id}' not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(course, k, v)
    db.commit()
    db.refresh(course)
    return course


# --- Module 4: Enrollments ---
@router.get("/enrollments", response_model=list[EnrollmentOut])
def list_enrollments(
    learner_id: Optional[str] = Query(default=None, alias="learnerId"),
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    stmt = select(Enrollment).order_by(Enrollment.created_at.desc())
    if learner_id:
        _ensure_learner_access(db, user, learner_id)
        stmt = stmt.where(Enrollment.learner_id == learner_id)
    elif user.role == "learner":
        stmt = stmt.where(Enrollment.learner_id == user.learner_id)
    elif user.role == "parent":
        linked_ids = db.execute(
            select(ParentLink.learner_id).where(
                ParentLink.parent_user_id == user.user_id,
                ParentLink.verified.is_(True),
            )
        ).scalars().all()
        if not linked_ids:
            return []
        stmt = stmt.where(Enrollment.learner_id.in_(linked_ids))
    elif user.role == "mechanic":
        raise OfficeError(403, "FORBIDDEN", "Not authorized.")

    if status:
        stmt = stmt.where(Enrollment.status == status)
    rows = db.execute(stmt).scalars().all()
    return [enrollment_to_out(r) for r in rows]


@router.get("/enrollments/{enrollment_id}", response_model=EnrollmentOut)
def get_enrollment(
    enrollment_id: str,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    enr = db.get(Enrollment, enrollment_id)
    if not enr:
        raise OfficeError(404, "ENROLLMENT_NOT_FOUND", f"Enrollment '{enrollment_id}' not found.")
    _ensure_learner_access(db, user, enr.learner_id)
    return enrollment_to_out(enr)


@router.post("/enrollments", response_model=EnrollmentOut, status_code=201)
def create_enrollment(
    payload: EnrollmentCreate,
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin", "staff", "learner"})),
):
    if user.role == "learner" and payload.learner_id != user.learner_id:
        raise OfficeError(403, "FORBIDDEN", "Students can only enroll their own learner profile.")

    discount_paise = 0 if user.role == "learner" else payload.discount_paise
    enr = create_enrollment_with_snapshot(
        db,
        learner_id=payload.learner_id,
        course_code=payload.course_code,
        payment_plan=payload.payment_plan,
        enrolled_on=payload.enrolled_on or get_settings().demo_date,
        source_enquiry_id=payload.source_enquiry_id,
        existing_licence_confirmed=payload.existing_licence_confirmed,
        create_invoice=True if user.role == "learner" else payload.create_invoice,
        discount_paise=discount_paise,
        govt_fee_paise=payload.govt_fee_paise,
        notes=payload.notes,
    )
    db.commit()
    db.refresh(enr)
    learner = db.get(Learner, enr.learner_id)
    if learner:
        _ensure_student_account(
            learner_id=learner.id,
            student_name=learner.name,
            email=learner.email,
            phone=learner.phone,
        )
    return enrollment_to_out(enr)


# --- Module 5: Documents & Digital Signatures ---
@router.get("/learners/{learner_id}/documents", response_model=list[DocumentOut])
def list_learner_documents(
    learner_id: str,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    _ensure_learner_access(db, user, learner_id)
    docs = db.execute(
        select(Document).where(Document.learner_id == learner_id).order_by(Document.created_at.desc())
    ).scalars().all()
    return [document_to_out(d) for d in docs]


@router.post("/learners/{learner_id}/documents", response_model=DocumentOut, status_code=201)
async def upload_learner_document(
    learner_id: str,
    doc_type: str = Form(..., alias="docType"),
    title: str = Form(default=""),
    notes: str = Form(default=""),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    if not (user.is_office_staff or (user.role == "learner" and user.learner_id == learner_id)):
        raise OfficeError(403, "FORBIDDEN", "Not authorized to upload documents for this learner.")
    if not db.get(Learner, learner_id):
        raise OfficeError(404, "LEARNER_NOT_FOUND", f"Learner '{learner_id}' not found.")

    cfg = get_settings()
    safe_name = _safe_filename(file.filename or "doc.png")
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        raise OfficeError(422, "UNSUPPORTED_FILE_TYPE", f"Allowed file types: {', '.join(sorted(ALLOWED_UPLOAD_EXTENSIONS))}")

    data = await file.read()
    if len(data) > cfg.max_upload_bytes:
        raise OfficeError(422, "FILE_TOO_LARGE", "Maximum file size is 5 MB.")

    doc_id = new_id("DOC")
    mime_type = file.content_type or "application/octet-stream"
    supabase_url = os.getenv("SUPABASE_URL", "").rstrip("/")
    supabase_key = os.getenv("SUPABASE_SECRET_KEY", "")
    bucket = os.getenv("SUPABASE_STORAGE_BUCKET", "vehicle-docs")

    if supabase_url and supabase_key:
        object_path = f"student_docs/{learner_id}/{doc_id}_{safe_name.replace(' ', '_')}"
        resp = httpx.post(
            f"{supabase_url}/storage/v1/object/{bucket}/{object_path}",
            headers={
                "apikey": supabase_key,
                "Authorization": f"Bearer {supabase_key}",
                "Content-Type": mime_type,
                "x-upsert": "true",
            },
            content=data,
            timeout=20.0,
        )
        if resp.status_code >= 400:
            raise OfficeError(502, "STORAGE_UPLOAD_FAILED", f"Supabase Storage upload failed: {resp.text}")
        storage_path = f"supabase://{bucket}/{object_path}"
    else:
        target_dir = cfg.upload_dir / learner_id
        target_dir.mkdir(parents=True, exist_ok=True)
        target_path = target_dir / f"{doc_id}_{safe_name}"
        target_path.write_bytes(data)
        storage_path = str(target_path)

    doc = Document(
        id=doc_id,
        learner_id=learner_id,
        doc_type=doc_type,
        title=title.strip() or safe_name,
        status="received",
        file_name=safe_name,
        mime_type=mime_type,
        size_bytes=len(data),
        storage_path=storage_path,
        notes=notes or None,
    )
    db.add(doc)
    refresh_learner_document_status(db, learner_id)
    db.commit()
    db.refresh(doc)
    return document_to_out(doc)


@router.post("/learners/{learner_id}/signature", response_model=DocumentOut, status_code=201)
def save_enrollment_signature(
    learner_id: str,
    payload: SignatureCreate,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    if not (user.is_office_staff or (user.role == "learner" and user.learner_id == learner_id)):
        raise OfficeError(403, "FORBIDDEN", "Not authorized to sign for this learner.")
    learner = db.get(Learner, learner_id)
    if not learner:
        raise OfficeError(404, "LEARNER_NOT_FOUND", f"Learner '{learner_id}' not found.")
    if not payload.signature_data_url.startswith("data:image/"):
        raise OfficeError(422, "INVALID_SIGNATURE", "Signature must be a valid image data URL.")

    doc = Document(
        id=new_id("SIG"),
        learner_id=learner_id,
        doc_type="enrollment_signature",
        title=f"Digital Enrollment Signature — {payload.signer_name or learner.name}",
        status="verified",
        file_name=f"{learner_id}_signature.png",
        mime_type="image/png",
        size_bytes=len(payload.signature_data_url),
        signature_data_url=payload.signature_data_url,
        signed_at=datetime.now(timezone.utc),
        verified_by=user.user_id,
        verified_at=datetime.now(timezone.utc),
        notes=payload.notes,
    )
    db.add(doc)
    refresh_learner_document_status(db, learner_id)
    db.commit()
    db.refresh(doc)
    return document_to_out(doc)


@router.patch("/documents/{doc_id}/verify", response_model=DocumentOut)
def verify_document(
    doc_id: str,
    payload: DocumentVerifyRequest,
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin", "staff"})),
):
    doc = db.get(Document, doc_id)
    if not doc:
        raise OfficeError(404, "DOCUMENT_NOT_FOUND", f"Document '{doc_id}' not found.")
    doc.status = payload.status
    if payload.notes is not None:
        doc.notes = payload.notes
    if payload.status == "verified":
        if payload.admin_signature_data_url:
            if not payload.admin_signature_data_url.startswith("data:image/"):
                raise OfficeError(422, "INVALID_SIGNATURE", "Admin approval signature must be a valid image.")
            admin_sig = Document(
                id=new_id("ASIG"),
                learner_id=doc.learner_id,
                doc_type="admin_verification_signature",
                title=f"Admin Approval Signature — {doc.title}",
                status="verified",
                file_name=f"{doc.id}_admin_approval.png",
                mime_type="image/png",
                size_bytes=len(payload.admin_signature_data_url),
                signature_data_url=payload.admin_signature_data_url,
                signed_at=datetime.now(timezone.utc),
                verified_by=user.user_id,
                verified_at=datetime.now(timezone.utc),
                notes=f"Approved document {doc.id} ({doc.title})",
            )
            db.add(admin_sig)
        doc.verified_by = user.user_id
        doc.verified_at = datetime.now(timezone.utc)
    refresh_learner_document_status(db, doc.learner_id)
    db.commit()
    db.refresh(doc)
    return document_to_out(doc)


@router.get("/documents/{doc_id}/file")
def download_document_file(
    doc_id: str,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    doc = db.get(Document, doc_id)
    if not doc:
        raise OfficeError(404, "DOCUMENT_NOT_FOUND", f"Document '{doc_id}' not found.")
    _ensure_learner_access(db, user, doc.learner_id)
    if not doc.storage_path:
        raise OfficeError(404, "FILE_NOT_STORED", "No binary file attached to this document record.")
    mime = doc.mime_type or "application/octet-stream"
    filename = doc.file_name or doc.id

    if doc.storage_path.startswith("supabase://"):
        supabase_url = os.getenv("SUPABASE_URL", "").rstrip("/")
        supabase_key = os.getenv("SUPABASE_SECRET_KEY", "")
        bucket = os.getenv("SUPABASE_STORAGE_BUCKET", "vehicle-docs")
        if not (supabase_url and supabase_key):
            raise OfficeError(500, "STORAGE_NOT_CONFIGURED", "Supabase Storage credentials are missing.")
        prefix = f"supabase://{bucket}/"
        object_path = doc.storage_path[len(prefix):] if doc.storage_path.startswith(prefix) else doc.storage_path
        resp = httpx.get(
            f"{supabase_url}/storage/v1/object/{bucket}/{object_path}",
            headers={"apikey": supabase_key, "Authorization": f"Bearer {supabase_key}"},
            timeout=20.0,
        )
        if resp.status_code == 404:
            raise OfficeError(404, "FILE_MISSING", "Stored file not found in cloud storage.")
        if resp.status_code >= 400:
            raise OfficeError(502, "STORAGE_DOWNLOAD_FAILED", f"Supabase Storage download failed: {resp.text}")
        return Response(
            content=resp.content,
            media_type=mime,
            headers={"Content-Disposition": f'inline; filename="{filename}"'},
        )

    path = Path(doc.storage_path)
    if not path.exists():
        raise OfficeError(404, "FILE_MISSING", "Stored file not found on disk.")
    return FileResponse(path=str(path), media_type=mime, filename=filename)


# --- Module 6: Billing, Invoices, Payments & Charge Sync ---
@router.get("/invoices", response_model=list[InvoiceOut])
def list_invoices(
    learner_id: Optional[str] = Query(default=None, alias="learnerId"),
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    stmt = select(Invoice).order_by(Invoice.issue_date.desc(), Invoice.created_at.desc())
    if learner_id:
        _ensure_learner_access(db, user, learner_id)
        stmt = stmt.where(Invoice.learner_id == learner_id)
    elif user.role == "learner":
        stmt = stmt.where(Invoice.learner_id == user.learner_id)
    elif user.role == "parent":
        linked_ids = db.execute(
            select(ParentLink.learner_id).where(
                ParentLink.parent_user_id == user.user_id,
                ParentLink.verified.is_(True),
            )
        ).scalars().all()
        if not linked_ids:
            return []
        stmt = stmt.where(Invoice.learner_id.in_(linked_ids))
    elif not user.is_office_staff:
        raise OfficeError(403, "FORBIDDEN", "Not authorized to view invoices.")

    if status:
        stmt = stmt.where(Invoice.status == status)
    rows = db.execute(stmt).scalars().all()
    if not rows:
        return []
    inv_ids = [i.id for i in rows]
    learner_ids = list({i.learner_id for i in rows})
    learners = {
        l.id: l
        for l in db.execute(select(Learner).where(Learner.id.in_(learner_ids))).scalars().all()
    }
    items_by_inv: dict[str, list[InvoiceItem]] = {}
    for it in db.execute(
        select(InvoiceItem).where(InvoiceItem.invoice_id.in_(inv_ids)).order_by(InvoiceItem.created_at)
    ).scalars().all():
        items_by_inv.setdefault(it.invoice_id, []).append(it)
    pays_by_inv: dict[str, list[Payment]] = {}
    for p in db.execute(
        select(Payment).where(Payment.invoice_id.in_(inv_ids)).order_by(Payment.received_at)
    ).scalars().all():
        pays_by_inv.setdefault(p.invoice_id, []).append(p)
    return [
        invoice_to_out(
            db,
            i,
            learner_map=learners,
            items_override=items_by_inv.get(i.id, []),
            payments_override=pays_by_inv.get(i.id, []),
        )
        for i in rows
    ]


@router.get("/invoices/{invoice_id}", response_model=InvoiceOut)
def get_invoice(
    invoice_id: str,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    inv = db.get(Invoice, invoice_id)
    if not inv:
        raise OfficeError(404, "INVOICE_NOT_FOUND", f"Invoice '{invoice_id}' not found.")
    _ensure_learner_access(db, user, inv.learner_id)
    return invoice_to_out(db, inv)


@router.post("/invoices", response_model=InvoiceOut, status_code=201)
def create_invoice(
    payload: InvoiceCreate,
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
):
    if not db.get(Learner, payload.learner_id):
        raise OfficeError(404, "LEARNER_NOT_FOUND", f"Learner '{payload.learner_id}' not found.")
    settings = get_or_create_settings(db)
    issue_date = payload.issue_date or get_settings().demo_date
    enr = db.get(Enrollment, payload.enrollment_id) if payload.enrollment_id else None

    inv = Invoice(
        id=new_id("INV"),
        invoice_number=generate_invoice_number(db, issue_date),
        learner_id=payload.learner_id,
        enrollment_id=enr.id if enr else None,
        issue_date=issue_date,
        due_date=payload.due_date or (issue_date + timedelta(days=30)),
        discount_paise=payload.discount_paise,
        gst_rate_bps=payload.gst_rate_bps if payload.gst_rate_bps is not None else settings.gst_rate_bps,
        gst_inclusive=payload.gst_inclusive if payload.gst_inclusive is not None else settings.gst_inclusive,
        notes=payload.notes,
    )
    db.add(inv)
    db.flush()

    for it in payload.items:
        # Block creating duplicate base course invoices for the same enrollment
        if it.category == "course" and enr is not None:
            existing_course_item = db.execute(
                select(InvoiceItem)
                .join(Invoice, Invoice.id == InvoiceItem.invoice_id)
                .where(
                    Invoice.enrollment_id == enr.id,
                    Invoice.status != "void",
                    InvoiceItem.category == "course",
                )
            ).scalar_one_or_none()
            if existing_course_item:
                raise OfficeError(
                    409,
                    "DUPLICATE_COURSE_INVOICE",
                    f"A base course invoice already exists for enrollment '{enr.id}'.",
                )
        _add_item_with_guards(db, inv, enr, it)

    recalculate_invoice(db, inv)
    db.commit()
    db.refresh(inv)
    return invoice_to_out(db, inv)


def _add_item_with_guards(db: Session, inv: Invoice, enr: Optional[Enrollment], it: InvoiceItemCreate) -> InvoiceItem:
    # Prevent double-charging licence assistance when included in CAR_PLUS enrollment
    if it.category == "licence_service" and enr and enr.includes_licence_assistance_snapshot:
        raise OfficeError(
            409,
            "DUPLICATE_LICENCE_ASSISTANCE",
            f"Licence assistance is already included in {enr.course_code} enrollment {enr.id}.",
        )
    # Prevent duplicate source_lesson_id
    if it.source_lesson_id:
        dup = db.execute(
            select(InvoiceItem).where(InvoiceItem.source_lesson_id == it.source_lesson_id)
        ).scalar_one_or_none()
        if dup:
            raise OfficeError(
                409,
                "DUPLICATE_SOURCE_LESSON",
                f"Lesson '{it.source_lesson_id}' has already been billed on invoice {dup.invoice_id}.",
            )

    is_govt = it.is_govt_fee if it.is_govt_fee is not None else (it.category == "govt_fee")
    is_taxable = False if is_govt else (it.is_taxable if it.is_taxable is not None else True)
    item = InvoiceItem(
        id=new_id("ITM"),
        invoice_id=inv.id,
        category=it.category,
        description=it.description,
        quantity=it.quantity,
        unit_price_paise=it.unit_price_paise,
        amount_paise=it.quantity * it.unit_price_paise,
        is_govt_fee=is_govt,
        is_taxable=is_taxable,
        source_lesson_id=it.source_lesson_id,
        course_code_ref=it.course_code_ref,
    )
    db.add(item)
    return item


@router.post("/invoices/{invoice_id}/items", response_model=InvoiceOut, status_code=201)
def add_invoice_item(
    invoice_id: str,
    payload: InvoiceItemCreate,
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
):
    inv = db.get(Invoice, invoice_id)
    if not inv:
        raise OfficeError(404, "INVOICE_NOT_FOUND", f"Invoice '{invoice_id}' not found.")
    enr = db.get(Enrollment, inv.enrollment_id) if inv.enrollment_id else None
    _add_item_with_guards(db, inv, enr, payload)
    recalculate_invoice(db, inv)
    db.commit()
    db.refresh(inv)
    return invoice_to_out(db, inv)


@router.post("/invoices/{invoice_id}/payments", response_model=PaymentOut, status_code=201)
def record_payment(
    invoice_id: str,
    payload: PaymentCreate,
    request: Request,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin", "staff"})),
):
    path = str(request.url.path)
    cached = get_idempotent_response(db, idempotency_key, "POST", path)
    if cached is not None:
        return JSONResponse(status_code=cached[0], content=cached[1])

    inv = db.get(Invoice, invoice_id)
    if not inv:
        raise OfficeError(404, "INVOICE_NOT_FOUND", f"Invoice '{invoice_id}' not found.")
    if inv.status == "void":
        raise OfficeError(409, "INVOICE_VOID", "Cannot record payment against a void invoice.")
    if inv.due_paise <= 0 or inv.status == "paid":
        raise OfficeError(409, "INVOICE_ALREADY_PAID", "This invoice is already fully paid.")
    if payload.amount_paise <= 0:
        raise OfficeError(422, "INVALID_AMOUNT", "Payment amount must be greater than zero.")
    if payload.received_at is not None:
        pay_date_ist = payload.received_at.astimezone(IST).date() if payload.received_at.tzinfo else payload.received_at.date()
        if pay_date_ist > today_ist():
            raise OfficeError(422, "INVALID_PAYMENT_DATE", "Payment date cannot be in the future.")

    # Idempotency check by payment column as well
    if idempotency_key:
        existing_pay = db.execute(
            select(Payment).where(Payment.idempotency_key == idempotency_key)
        ).scalar_one_or_none()
        if existing_pay:
            return existing_pay

    if payload.amount_paise > inv.due_paise:
        raise OfficeError(
            409,
            "OVERPAYMENT_NOT_ALLOWED",
            f"Payment of {payload.amount_paise} paise exceeds pending due of {inv.due_paise} paise.",
        )

    received_at = payload.received_at or datetime.now(timezone.utc)
    payment = Payment(
        id=new_id("PAY"),
        invoice_id=inv.id,
        learner_id=inv.learner_id,
        receipt_number=generate_receipt_number(db, received_at),
        amount_paise=payload.amount_paise,
        method=payload.method,
        reference=payload.reference,
        received_at=received_at,
        recorded_by=user.user_id,
        idempotency_key=idempotency_key,
        notes=payload.notes,
    )
    db.add(payment)
    recalculate_invoice(db, inv)
    db.commit()
    db.refresh(payment)

    out = PaymentOut.model_validate(payment).model_dump(mode="json", by_alias=True)
    store_idempotent_response(db, idempotency_key, "POST", path, 201, out)
    return JSONResponse(status_code=201, content=out)


@router.post("/invoices/{invoice_id}/pay", response_model=PaymentOut, status_code=201)
def student_pay_invoice(
    invoice_id: str,
    payload: PaymentCreate,
    request: Request,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    """Allow an authenticated learner to submit payment for their own invoice (demo checkout)."""
    path = str(request.url.path)
    cached = get_idempotent_response(db, idempotency_key, "POST", path)
    if cached is not None:
        return JSONResponse(status_code=cached[0], content=cached[1])

    inv = db.get(Invoice, invoice_id)
    if not inv:
        raise OfficeError(404, "INVOICE_NOT_FOUND", f"Invoice '{invoice_id}' not found.")
    if user.role == "learner":
        if user.learner_id != inv.learner_id:
            raise OfficeError(403, "FORBIDDEN", "You can only pay your own invoices.")
    elif not user.is_office_staff:
        raise OfficeError(403, "FORBIDDEN", "Not authorized to pay this invoice.")

    if inv.status == "void":
        raise OfficeError(409, "INVOICE_VOID", "Cannot pay a void invoice.")
    if inv.due_paise <= 0 or inv.status == "paid":
        raise OfficeError(409, "INVOICE_ALREADY_PAID", "This invoice is already fully paid.")
    if payload.amount_paise <= 0:
        raise OfficeError(422, "INVALID_AMOUNT", "Payment amount must be greater than zero.")
    if payload.received_at is not None:
        pay_date_ist = payload.received_at.astimezone(IST).date() if payload.received_at.tzinfo else payload.received_at.date()
        if pay_date_ist > today_ist():
            raise OfficeError(422, "INVALID_PAYMENT_DATE", "Payment date cannot be in the future.")
    if idempotency_key:
        existing_pay = db.execute(
            select(Payment).where(Payment.idempotency_key == idempotency_key)
        ).scalar_one_or_none()
        if existing_pay:
            return existing_pay
    if payload.amount_paise > inv.due_paise:
        raise OfficeError(
            409,
            "OVERPAYMENT_NOT_ALLOWED",
            f"Payment exceeds pending due of ₹{inv.due_paise / 100:.2f}.",
        )

    received_at = payload.received_at or datetime.now(timezone.utc)
    payment = Payment(
        id=new_id("PAY"),
        invoice_id=inv.id,
        learner_id=inv.learner_id,
        receipt_number=generate_receipt_number(db, received_at),
        amount_paise=payload.amount_paise,
        method=payload.method,
        reference=payload.reference or f"DEMO/{payload.method.upper()}/{uuid.uuid4().hex[:6].upper()}",
        received_at=received_at,
        recorded_by=user.user_id,
        idempotency_key=idempotency_key,
        notes=payload.notes or "Paid via Student Portal (Demo)",
    )
    db.add(payment)
    recalculate_invoice(db, inv)
    db.commit()
    db.refresh(payment)

    out = PaymentOut.model_validate(payment).model_dump(mode="json", by_alias=True)
    store_idempotent_response(db, idempotency_key, "POST", path, 201, out)
    return JSONResponse(status_code=201, content=out)


@router.post("/invoices/{invoice_id}/remind")
def send_payment_reminder(
    invoice_id: str,
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
):
    """Send a real in-app payment reminder notification to the student's portal."""
    inv = db.get(Invoice, invoice_id)
    if not inv:
        raise OfficeError(404, "INVOICE_NOT_FOUND", f"Invoice '{invoice_id}' not found.")
    if inv.due_paise <= 0:
        raise OfficeError(409, "INVOICE_ALREADY_PAID", "This invoice is already fully paid.")

    due_inr = inv.due_paise / 100
    msg = f"Payment reminder: ₹{due_inr:,.2f} is pending on invoice {inv.invoice_number}. Please pay from Payments & Invoices in your Student Portal."
    from datetime import datetime as _dt
    from zoneinfo import ZoneInfo as _ZI
    dedupe_key = f"pay-remind-{inv.id}-{_dt.now(_ZI('Asia/Kolkata')).date().isoformat()}"

    notified = False
    try:
        from app.core.database import SessionLocal as CoreSessionLocal
        from app.core.models import User as CoreUser
        from app.features.support.models import Notification

        with CoreSessionLocal() as core_db:
            learner_user = core_db.query(CoreUser).filter(CoreUser.learner_id == inv.learner_id).first()
            recipient_id = learner_user.id if learner_user else f"U-{inv.learner_id}"
            existing = core_db.query(Notification).filter(Notification.dedupe_key == dedupe_key).first()
            if not existing:
                n = Notification(
                    id=new_id("NTF"),
                    recipient_user_id=recipient_id,
                    recipient_role="learner",
                    learner_id=inv.learner_id,
                    notification_type="pending_payment",
                    title=f"Payment Reminder · {inv.invoice_number}",
                    message=msg,
                    dedupe_key=dedupe_key,
                    is_read=False,
                    is_cancelled=False,
                    due_at=datetime.now(timezone.utc),
                )
                core_db.add(n)
                core_db.commit()
            else:
                existing.is_read = False
                existing.is_cancelled = False
                existing.message = msg
                existing.due_at = datetime.now(timezone.utc)
                core_db.commit()
            notified = True
    except Exception as exc:
        return {"ok": True, "notified": False, "message": msg, "detail": f"Notification store unavailable: {exc}"}

    return {"ok": True, "notified": notified, "invoiceId": inv.id, "learnerId": inv.learner_id, "message": msg}


@router.get("/balance", response_model=BalanceOut)
def get_balance(
    enrollment_id: Optional[str] = Query(default=None, alias="enrollmentId"),
    learner_id: Optional[str] = Query(default=None, alias="learnerId"),
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    if not enrollment_id and not learner_id:
        raise OfficeError(422, "MISSING_FILTER", "Provide enrollmentId or learnerId.")

    if enrollment_id:
        enr = db.get(Enrollment, enrollment_id)
        if not enr:
            raise OfficeError(404, "ENROLLMENT_NOT_FOUND", f"Enrollment '{enrollment_id}' not found.")
        _ensure_learner_access(db, user, enr.learner_id)
        stmt = select(Invoice).where(Invoice.enrollment_id == enrollment_id, Invoice.status != "void")
        resolved_learner_id = enr.learner_id
    else:
        assert learner_id is not None
        _ensure_learner_access(db, user, learner_id)
        stmt = select(Invoice).where(Invoice.learner_id == learner_id, Invoice.status != "void")
        resolved_learner_id = learner_id

    invs = db.execute(stmt).scalars().all()
    total = sum(i.total_paise for i in invs)
    paid = sum(i.paid_paise for i in invs)
    due = sum(i.due_paise for i in invs)
    govt = sum(i.govt_fee_paise for i in invs)
    return BalanceOut(
        enrollment_id=enrollment_id,
        learner_id=resolved_learner_id,
        total_paise=total,
        paid_paise=paid,
        due_paise=due,
        govt_fee_paise=govt,
        invoice_count=len(invs),
        has_pending_dues=due > 0,
    )


@router.post("/charges/sync", response_model=ChargeSyncResult)
def sync_charges(
    payload: Optional[ChargeSyncRequest] = None,
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
    peer: PeerAdapter = Depends(get_peer_adapter),
):
    req = payload or ChargeSyncRequest()
    return sync_lesson_charges(
        db,
        peer,
        learner_id=req.learner_id,
        from_date=req.from_date,
        to_date=req.to_date,
    )


# --- Module 7: Instructor Payroll (Admin Only) ---
@router.get("/payroll", response_model=PayrollReportOut)
def get_payroll(
    period: str = Query(default="month"),
    from_date: Optional[date] = Query(default=None, alias="from"),
    to_date: Optional[date] = Query(default=None, alias="to"),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
    peer: PeerAdapter = Depends(get_peer_adapter),
):
    start, end = _resolve_date_range(period, from_date, to_date)
    return calculate_payroll(peer, from_date=start, to_date=end)


# --- Module 8: Business Analytics & Owner Reports ---
@router.get("/reports/owner", response_model=OwnerReportOut)
def get_owner_report(
    period: str = Query(default="month"),
    from_date: Optional[date] = Query(default=None, alias="from"),
    to_date: Optional[date] = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
    _: UserContext = Depends(require_roles({"admin", "staff"})),
    peer: PeerAdapter = Depends(get_peer_adapter),
):
    start, end = _resolve_date_range(period, from_date, to_date)
    return build_owner_report(db, peer, period=period, from_date=start, to_date=end)


# --- Alerts Proxy (read-only notification bell in office UI) ---
@router.get("/alerts")
def list_office_alerts(
    user: UserContext = Depends(get_current_user),
    peer: PeerAdapter = Depends(get_peer_adapter),
):
    try:
        return peer.get_alerts(user.user_id)
    except PeerAdapterError as exc:
        return {"items": [], "peerError": str(exc)}
