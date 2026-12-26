"""Idempotent synthetic seed data for the Office domain.

Matches shared fixtures in Team_Integration.md:
- L01 Rahul Sharma (E01 CAR_PLUS, ₹10,500, ₹5,250 received, Parent P01 linked)
- L02 Priya Nair (E02 TWO, ₹3,500, prefers woman instructor I03)
- L03 Arjun Mehta (Trial enquiry without enrollment yet)
- L04 Kavita Rao (E04 REFRESH, existing licence holder)
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .models import (
    Course,
    Document,
    Enquiry,
    EnquiryEvent,
    Enrollment,
    Invoice,
    InvoiceItem,
    Learner,
    OfficeSetting,
    ParentLink,
    Payment,
)
from .services import recalculate_invoice, refresh_learner_document_status


def seed_office_data(db: Session) -> dict[str, int]:
    cfg = get_settings()
    d = cfg.demo_date
    now = datetime.now(timezone.utc)
    counts = {"courses": 0, "learners": 0, "enquiries": 0, "enrollments": 0}

    # 1. Settings
    if not db.get(OfficeSetting, "default"):
        db.add(OfficeSetting(
            id="default",
            gst_rate_bps=cfg.default_gst_rate_bps,
            gst_inclusive=cfg.default_gst_inclusive,
            extra_lesson_price_paise=cfg.default_extra_lesson_price_paise,
            school_name="FirstGear Driving School",
            school_address="FC Road, Shivajinagar, Pune 411004",
            school_gstin="27AABCF1234D1Z5",
        ))

    # 2. Courses (4 canonical PDF courses)
    courses_spec = [
        dict(
            id="TWO",
            code="TWO",
            name="Two-Wheeler",
            description="10 riding lessons of 30 minutes on a scooter plus a road signs class.",
            vehicle_type="scooter",
            price_paise=350000,
            included_lessons=10,
            duration_min=30,
            simulator_count=0,
            includes_home_pickup=False,
            includes_theory=True,
            includes_licence_assistance=False,
            includes_rto_booking=False,
            includes_test_car=False,
            requires_existing_licence=False,
            is_pay_per_lesson=False,
            extra_price_paise=35000,
            is_active=True,
        ),
        dict(
            id="CAR",
            code="CAR",
            name="Car Learner",
            description="20 driving lessons of 45 minutes in a dual-control car, home pick-up, theory classes, and 4 simulator sessions.",
            vehicle_type="car",
            price_paise=750000,
            included_lessons=20,
            duration_min=45,
            simulator_count=4,
            includes_home_pickup=True,
            includes_theory=True,
            includes_licence_assistance=False,
            includes_rto_booking=False,
            includes_test_car=False,
            requires_existing_licence=False,
            is_pay_per_lesson=False,
            extra_price_paise=45000,
            is_active=True,
        ),
        dict(
            id="CAR_PLUS",
            code="CAR_PLUS",
            name="Car + Licence",
            description="Everything in Car Learner, plus help with licence forms, an RTO test booking, and the school car on test day.",
            vehicle_type="car",
            price_paise=1050000,
            included_lessons=20,
            duration_min=45,
            simulator_count=4,
            includes_home_pickup=True,
            includes_theory=True,
            includes_licence_assistance=True,
            includes_rto_booking=True,
            includes_test_car=True,
            requires_existing_licence=False,
            is_pay_per_lesson=False,
            extra_price_paise=45000,
            is_active=True,
        ),
        dict(
            id="REFRESH",
            code="REFRESH",
            name="Refresher",
            description="One-hour lesson for existing licence holders who want their confidence back.",
            vehicle_type="car",
            price_paise=70000,
            included_lessons=0,
            duration_min=60,
            simulator_count=0,
            includes_home_pickup=False,
            includes_theory=False,
            includes_licence_assistance=False,
            includes_rto_booking=False,
            includes_test_car=False,
            requires_existing_licence=True,
            is_pay_per_lesson=True,
            extra_price_paise=70000,
            is_active=True,
        ),
    ]
    for spec in courses_spec:
        if not db.get(Course, spec["id"]):
            db.add(Course(**spec))
            counts["courses"] += 1
    db.flush()

    # 3. Learners
    learners_spec = [
        dict(
            id="L01",
            name="Rahul Sharma",
            age=24,
            phone="9822011001",
            email="rahul.sharma@example.com",
            address="12 Prabhat Road, Deccan Gymkhana, Pune",
            pickup_location="Prabhat Road Gate 2",
            preferred_time="07:00 AM",
            preferred_vehicle_type="car",
            instructor_preference="I02",
            has_ll=True,
            ll_number="MH12/2026/LL00101",
            has_dl=False,
            document_status="verified",
            guardian_name="Rajesh Sharma",
            guardian_phone="9822011000",
            notes="Active CAR_PLUS learner. Prefers morning slots before office.",
        ),
        dict(
            id="L02",
            name="Priya Nair",
            age=20,
            phone="9822011002",
            email="priya.nair@example.com",
            address="Kothrud Depot, Pune",
            pickup_location="Kothrud Bus Stand",
            preferred_time="08:00 AM",
            preferred_vehicle_type="scooter",
            instructor_preference="woman",
            has_ll=False,
            has_dl=False,
            document_status="received",
            guardian_name="Sunita Nair",
            guardian_phone="9822011099",
            notes="College student learning scooter; requested a woman instructor.",
        ),
        dict(
            id="L03",
            name="Arjun Mehta",
            age=27,
            phone="9822011003",
            email="arjun.mehta@example.com",
            address="Baner Road, Pune",
            pickup_location="Baner Balewadi Phata",
            preferred_time="07:30 AM",
            preferred_vehicle_type="car",
            instructor_preference="any",
            has_ll=False,
            has_dl=False,
            document_status="missing",
            notes="Nervous first-time car driver. Requested a trial lesson first.",
        ),
        dict(
            id="L04",
            name="Kavita Rao",
            age=31,
            phone="9822011004",
            email="kavita.rao@example.com",
            address="Aundh, Pune",
            pickup_location="Parihar Chowk, Aundh",
            preferred_time="05:00 PM",
            preferred_vehicle_type="car",
            instructor_preference="woman",
            has_ll=False,
            has_dl=True,
            dl_number="MH12 20190045123",
            document_status="verified",
            notes="Existing licence holder taking refresher sessions.",
        ),
    ]
    for spec in learners_spec:
        if not db.get(Learner, spec["id"]):
            db.add(Learner(**spec))
            counts["learners"] += 1
    db.flush()

    # 4. Parent link for L01 -> P01 (standalone switcher) and U-P01 (unified JWT login)
    if not db.get(ParentLink, "PL01"):
        db.add(ParentLink(
            id="PL01",
            parent_user_id="P01",
            learner_id="L01",
            parent_name="Rajesh Sharma",
            parent_phone="9822011000",
            relationship_label="Father",
            verified=True,
        ))
    if not db.get(ParentLink, "PL02"):
        db.add(ParentLink(
            id="PL02",
            parent_user_id="U-P01",
            learner_id="L01",
            parent_name="Suresh Sharma",
            parent_phone="+91-9822000021",
            relationship_label="Father",
            verified=True,
        ))

    # 5. Documents (synthetic)
    docs_spec = [
        ("DOC01", "L01", "id_proof", "Synthetic Aadhaar (Demo)", "verified", "rahul_id_demo.png"),
        ("DOC02", "L01", "address_proof", "Synthetic Electricity Bill (Demo)", "verified", "rahul_addr_demo.pdf"),
        ("DOC03", "L01", "photo", "Synthetic Passport Photo (Demo)", "verified", "rahul_photo_demo.png"),
        ("DOC04", "L01", "existing_ll", "Learner's Licence MH12/2026/LL00101", "verified", "rahul_ll_demo.pdf"),
        ("DOC05", "L02", "id_proof", "Synthetic College ID (Demo)", "received", "priya_id_demo.png"),
        ("DOC06", "L02", "address_proof", "Synthetic Rent Agreement (Demo)", "received", "priya_addr_demo.pdf"),
        ("DOC07", "L02", "photo", "Synthetic Photo (Demo)", "received", "priya_photo_demo.png"),
        ("DOC08", "L04", "id_proof", "Synthetic ID (Demo)", "verified", "kavita_id_demo.png"),
        ("DOC09", "L04", "address_proof", "Synthetic Address Proof (Demo)", "verified", "kavita_addr_demo.pdf"),
        ("DOC10", "L04", "photo", "Synthetic Photo (Demo)", "verified", "kavita_photo_demo.png"),
        ("DOC11", "L04", "existing_dl", "Driving Licence MH12 20190045123", "verified", "kavita_dl_demo.pdf"),
    ]
    for doc_id, lid, dtype, title, status, fname in docs_spec:
        if not db.get(Document, doc_id):
            db.add(Document(
                id=doc_id,
                learner_id=lid,
                doc_type=dtype,
                title=title,
                status=status,
                file_name=fname,
                mime_type="application/pdf" if fname.endswith(".pdf") else "image/png",
                size_bytes=42100,
                verified_by="U_STAFF" if status == "verified" else None,
                verified_at=now if status == "verified" else None,
            ))
    db.flush()
    for lid in ("L01", "L02", "L03", "L04"):
        refresh_learner_document_status(db, lid)

    # 6. Enquiries (3 converted, 1 trial_completed -> 75% conversion rate!)
    enquiries_spec = [
        dict(
            id="ENQ01",
            learner_id="L01",
            source="walk_in",
            stage="converted",
            student_name="Rahul Sharma",
            age=24,
            phone="9822011001",
            email="rahul.sharma@example.com",
            preferred_vehicle_type="car",
            has_ll=True,
            ll_status="Issued",
            preferred_lesson_time="07:00 AM",
            pickup_location="Prabhat Road Gate 2",
            instructor_preference="I02",
            trial_required=False,
            enquiry_date=d - timedelta(days=10),
            converted_enrollment_id="E01",
            notes="Father walked in to enroll Rahul.",
        ),
        dict(
            id="ENQ02",
            learner_id="L02",
            source="call",
            stage="converted",
            student_name="Priya Nair",
            age=20,
            phone="9822011002",
            email="priya.nair@example.com",
            preferred_vehicle_type="scooter",
            has_ll=False,
            ll_status="None",
            preferred_lesson_time="08:00 AM",
            pickup_location="Kothrud Bus Stand",
            instructor_preference="woman",
            trial_required=False,
            enquiry_date=d - timedelta(days=8),
            converted_enrollment_id="E02",
            notes="College student enquired by phone.",
        ),
        dict(
            id="ENQ03",
            learner_id="L03",
            source="whatsapp",
            stage="trial_completed",
            student_name="Arjun Mehta",
            age=27,
            phone="9822011003",
            email="arjun.mehta@example.com",
            preferred_vehicle_type="car",
            has_ll=False,
            ll_status="None",
            preferred_lesson_time="07:30 AM",
            pickup_location="Baner Balewadi Phata",
            instructor_preference="any",
            trial_required=True,
            trial_booking_id="TR-DEMO03",
            trial_notes="Comfortable with steering; interested in CAR_PLUS.",
            follow_up_date=d + timedelta(days=1),
            enquiry_date=d - timedelta(days=2),
            notes="WhatsApp enquiry for a trial lesson.",
        ),
        dict(
            id="ENQ04",
            learner_id="L04",
            source="call",
            stage="converted",
            student_name="Kavita Rao",
            age=31,
            phone="9822011004",
            email="kavita.rao@example.com",
            preferred_vehicle_type="car",
            has_ll=False,
            ll_status="Holds DL",
            preferred_lesson_time="05:00 PM",
            pickup_location="Parihar Chowk, Aundh",
            instructor_preference="woman",
            trial_required=False,
            enquiry_date=d - timedelta(days=6),
            converted_enrollment_id="E04",
            notes="Existing licence holder wanting highway confidence.",
        ),
    ]
    for spec in enquiries_spec:
        if not db.get(Enquiry, spec["id"]):
            db.add(Enquiry(**spec))
            db.add(EnquiryEvent(
                id=f"EV-{spec['id']}",
                enquiry_id=spec["id"],
                event_type="created",
                to_stage=spec["stage"],
                note=f"Seeded {spec['source']} enquiry",
                actor_user_id="U_STAFF",
            ))
            counts["enquiries"] += 1
    db.flush()

    # 7. Enrollments
    enrollments_spec = [
        dict(
            id="E01",
            learner_id="L01",
            course_id="CAR_PLUS",
            source_enquiry_id="ENQ01",
            course_code="CAR_PLUS",
            course_name_snapshot="Car + Licence",
            vehicle_type="car",
            price_paise_snapshot=1050000,
            included_lessons=20,
            duration_min=45,
            simulator_count=4,
            extra_price_paise=45000,
            includes_home_pickup_snapshot=True,
            includes_theory_snapshot=True,
            includes_licence_assistance_snapshot=True,
            includes_rto_booking_snapshot=True,
            includes_test_car_snapshot=True,
            payment_plan="half_split",
            status="active",
            enrolled_on=d - timedelta(days=9),
        ),
        dict(
            id="E02",
            learner_id="L02",
            course_id="TWO",
            source_enquiry_id="ENQ02",
            course_code="TWO",
            course_name_snapshot="Two-Wheeler",
            vehicle_type="scooter",
            price_paise_snapshot=350000,
            included_lessons=10,
            duration_min=30,
            simulator_count=0,
            extra_price_paise=35000,
            includes_home_pickup_snapshot=False,
            includes_theory_snapshot=True,
            includes_licence_assistance_snapshot=False,
            includes_rto_booking_snapshot=False,
            includes_test_car_snapshot=False,
            payment_plan="full",
            status="active",
            enrolled_on=d - timedelta(days=7),
        ),
        dict(
            id="E04",
            learner_id="L04",
            course_id="REFRESH",
            source_enquiry_id="ENQ04",
            course_code="REFRESH",
            course_name_snapshot="Refresher",
            vehicle_type="car",
            price_paise_snapshot=70000,
            included_lessons=0,
            duration_min=60,
            simulator_count=0,
            extra_price_paise=70000,
            includes_home_pickup_snapshot=False,
            includes_theory_snapshot=False,
            includes_licence_assistance_snapshot=False,
            includes_rto_booking_snapshot=False,
            includes_test_car_snapshot=False,
            payment_plan="full",
            status="active",
            enrolled_on=d - timedelta(days=5),
        ),
    ]
    for spec in enrollments_spec:
        if not db.get(Enrollment, spec["id"]):
            db.add(Enrollment(**spec))
            counts["enrollments"] += 1
    db.flush()

    # 8. Seed Invoices & Payments matching Team_Integration.md
    # L01: ₹10,500 total (GST 0% demo invoice so ₹5,250 paid leaves exactly ₹5,250 pending!)
    if not db.get(Invoice, "INV01"):
        inv1 = Invoice(
            id="INV01",
            invoice_number=f"FG/{d.strftime('%Y%m')}/0001",
            learner_id="L01",
            enrollment_id="E01",
            issue_date=d - timedelta(days=9),
            due_date=d + timedelta(days=7),
            gst_rate_bps=0,
            gst_inclusive=False,
            notes="Car + Licence package (GST configurable in settings).",
        )
        db.add(inv1)
        db.flush()
        db.add(InvoiceItem(
            id="ITM01",
            invoice_id="INV01",
            category="course",
            description="Car + Licence (CAR_PLUS) — 20 lessons × 45 min + licence assistance & test car",
            quantity=1,
            unit_price_paise=1050000,
            amount_paise=1050000,
            is_govt_fee=False,
            is_taxable=True,
            course_code_ref="CAR_PLUS",
        ))
        db.add(Payment(
            id="PAY01",
            invoice_id="INV01",
            learner_id="L01",
            receipt_number=f"RCP/{d.strftime('%Y%m')}/0001",
            amount_paise=525000,
            method="upi",
            reference="UPI/202612/FG001",
            received_at=now - timedelta(days=9),
            recorded_by="U_STAFF",
            idempotency_key="seed-pay-01",
            notes="50% joining installment",
        ))
        recalculate_invoice(db, inv1)

    if not db.get(Invoice, "INV02"):
        inv2 = Invoice(
            id="INV02",
            invoice_number=f"FG/{d.strftime('%Y%m')}/0002",
            learner_id="L02",
            enrollment_id="E02",
            issue_date=d - timedelta(days=7),
            due_date=d + timedelta(days=7),
            gst_rate_bps=1800,
            gst_inclusive=True,
            notes="Two-Wheeler package (18% GST inclusive) + ₹500 Govt RTO fee shown separately.",
        )
        db.add(inv2)
        db.flush()
        db.add(InvoiceItem(
            id="ITM02",
            invoice_id="INV02",
            category="course",
            description="Two-Wheeler (TWO) — 10 scooter lessons × 30 min",
            quantity=1,
            unit_price_paise=350000,
            amount_paise=350000,
            is_govt_fee=False,
            is_taxable=True,
            course_code_ref="TWO",
        ))
        db.add(InvoiceItem(
            id="ITM03",
            invoice_id="INV02",
            category="govt_fee",
            description="Government RTO Learner's Licence Fee (Pass-through)",
            quantity=1,
            unit_price_paise=50000,
            amount_paise=50000,
            is_govt_fee=True,
            is_taxable=False,
        ))
        db.add(Payment(
            id="PAY02",
            invoice_id="INV02",
            learner_id="L02",
            receipt_number=f"RCP/{d.strftime('%Y%m')}/0002",
            amount_paise=400000,
            method="card",
            reference="CARD/88412",
            received_at=now - timedelta(days=7),
            recorded_by="U_STAFF",
            idempotency_key="seed-pay-02",
            notes="Full payment received",
        ))
        recalculate_invoice(db, inv2)

    db.commit()
    return counts
