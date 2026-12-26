"""SQLAlchemy 2.0 ORM models exclusively owned by the Office domain.

All tables use the `office_` prefix and avoid duplicating user, instructor,
vehicle, lesson, booking, or driving-licence workflow entities owned by peers.
All monetary columns are integer paise (₹450 = 45000).
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from .db import OfficeBase


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class OfficeSetting(OfficeBase):
    __tablename__ = "office_settings"

    id = Column(String(32), primary_key=True, default="default")
    gst_rate_bps = Column(Integer, nullable=False, default=1800)  # 18.00%
    gst_inclusive = Column(Boolean, nullable=False, default=False)
    extra_lesson_price_paise = Column(Integer, nullable=False, default=45000)  # ₹450
    school_name = Column(String(120), nullable=False, default="FirstGear Driving School")
    school_address = Column(String(255), nullable=False, default="FC Road, Shivajinagar, Pune 411004")
    school_gstin = Column(String(32), nullable=False, default="27AABCF1234D1Z5")
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class Learner(OfficeBase):
    __tablename__ = "office_learners"

    id = Column(String(32), primary_key=True)  # e.g., L01, L02, L03
    name = Column(String(160), nullable=False, index=True)
    age = Column(Integer, nullable=True)
    phone = Column(String(32), nullable=False, index=True)
    email = Column(String(160), nullable=True)
    address = Column(Text, nullable=True)
    pickup_location = Column(String(255), nullable=True)
    preferred_time = Column(String(80), nullable=True)
    preferred_vehicle_type = Column(String(32), nullable=True)  # car | scooter
    instructor_preference = Column(String(64), nullable=True)  # e.g., woman | any | I02
    has_ll = Column(Boolean, nullable=False, default=False)
    ll_number = Column(String(64), nullable=True)
    has_dl = Column(Boolean, nullable=False, default=False)
    dl_number = Column(String(64), nullable=True)
    document_status = Column(String(32), nullable=False, default="missing")  # missing | partial | received | verified
    guardian_name = Column(String(160), nullable=True)
    guardian_phone = Column(String(32), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    parent_links = relationship("ParentLink", back_populates="learner", cascade="all, delete-orphan")
    enrollments = relationship("Enrollment", back_populates="learner", cascade="all, delete-orphan")
    documents = relationship("Document", back_populates="learner", cascade="all, delete-orphan")
    enquiries = relationship("Enquiry", back_populates="learner")
    invoices = relationship("Invoice", back_populates="learner")


class ParentLink(OfficeBase):
    __tablename__ = "office_parent_links"
    __table_args__ = (
        UniqueConstraint("parent_user_id", "learner_id", name="uq_office_parent_learner"),
    )

    id = Column(String(32), primary_key=True)
    parent_user_id = Column(String(64), nullable=False, index=True)
    learner_id = Column(String(32), ForeignKey("office_learners.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_name = Column(String(160), nullable=False, default="")
    parent_phone = Column(String(32), nullable=True)
    relationship_label = Column(String(64), nullable=False, default="Guardian")
    verified = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    learner = relationship("Learner", back_populates="parent_links")


class Enquiry(OfficeBase):
    __tablename__ = "office_enquiries"

    id = Column(String(32), primary_key=True)
    learner_id = Column(String(32), ForeignKey("office_learners.id", ondelete="SET NULL"), nullable=True, index=True)
    source = Column(String(32), nullable=False)  # call | walk_in | whatsapp
    stage = Column(String(32), nullable=False, default="new", index=True)
    # Stages: new | contacted | trial_requested | trial_completed | converted | closed
    student_name = Column(String(160), nullable=False)
    age = Column(Integer, nullable=True)
    phone = Column(String(32), nullable=False, index=True)
    email = Column(String(160), nullable=True)
    address = Column(Text, nullable=True)
    preferred_vehicle_type = Column(String(32), nullable=False, default="car")  # car | scooter
    has_ll = Column(Boolean, nullable=False, default=False)
    ll_status = Column(String(64), nullable=True)
    preferred_lesson_time = Column(String(80), nullable=True)
    pickup_location = Column(String(255), nullable=True)
    instructor_preference = Column(String(64), nullable=True)
    trial_required = Column(Boolean, nullable=False, default=False)
    trial_booking_id = Column(String(64), nullable=True)
    trial_notes = Column(Text, nullable=True)
    follow_up_date = Column(Date, nullable=True, index=True)
    enquiry_date = Column(Date, nullable=False, index=True)
    notes = Column(Text, nullable=True)
    converted_enrollment_id = Column(String(32), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    learner = relationship("Learner", back_populates="enquiries")
    events = relationship("EnquiryEvent", back_populates="enquiry", cascade="all, delete-orphan", order_by="EnquiryEvent.created_at")


class EnquiryEvent(OfficeBase):
    __tablename__ = "office_enquiry_events"

    id = Column(String(32), primary_key=True)
    enquiry_id = Column(String(32), ForeignKey("office_enquiries.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type = Column(String(64), nullable=False)
    from_stage = Column(String(32), nullable=True)
    to_stage = Column(String(32), nullable=True)
    note = Column(Text, nullable=True)
    actor_user_id = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    enquiry = relationship("Enquiry", back_populates="events")


class Course(OfficeBase):
    __tablename__ = "office_courses"
    __table_args__ = (
        CheckConstraint("price_paise >= 0", name="ck_office_course_price_nonneg"),
        CheckConstraint("extra_price_paise >= 0", name="ck_office_course_extra_nonneg"),
        CheckConstraint("duration_min > 0", name="ck_office_course_duration_pos"),
    )

    id = Column(String(32), primary_key=True)  # TWO, CAR, CAR_PLUS, REFRESH, or custom
    code = Column(String(32), nullable=False, unique=True, index=True)
    name = Column(String(120), nullable=False)
    description = Column(Text, nullable=False, default="")
    vehicle_type = Column(String(32), nullable=False)  # car | scooter
    price_paise = Column(Integer, nullable=False)
    included_lessons = Column(Integer, nullable=False, default=0)  # 0 for pay-per-lesson (REFRESH)
    duration_min = Column(Integer, nullable=False)
    simulator_count = Column(Integer, nullable=False, default=0)
    includes_home_pickup = Column(Boolean, nullable=False, default=False)
    includes_theory = Column(Boolean, nullable=False, default=False)
    includes_licence_assistance = Column(Boolean, nullable=False, default=False)
    includes_rto_booking = Column(Boolean, nullable=False, default=False)
    includes_test_car = Column(Boolean, nullable=False, default=False)
    requires_existing_licence = Column(Boolean, nullable=False, default=False)
    is_pay_per_lesson = Column(Boolean, nullable=False, default=False)
    extra_price_paise = Column(Integer, nullable=False, default=45000)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class Enrollment(OfficeBase):
    __tablename__ = "office_enrollments"
    __table_args__ = (
        CheckConstraint("price_paise_snapshot >= 0", name="ck_office_enrollment_price_nonneg"),
    )

    id = Column(String(32), primary_key=True)  # e.g., E01, E02
    learner_id = Column(String(32), ForeignKey("office_learners.id", ondelete="CASCADE"), nullable=False, index=True)
    course_id = Column(String(32), ForeignKey("office_courses.id", ondelete="RESTRICT"), nullable=False)
    source_enquiry_id = Column(String(32), ForeignKey("office_enquiries.id", ondelete="SET NULL"), nullable=True)

    # Immutable snapshots from course at time of enrollment
    course_code = Column(String(32), nullable=False)
    course_name_snapshot = Column(String(120), nullable=False)
    vehicle_type = Column(String(32), nullable=False)
    price_paise_snapshot = Column(Integer, nullable=False)
    included_lessons = Column(Integer, nullable=False, default=0)
    duration_min = Column(Integer, nullable=False)
    simulator_count = Column(Integer, nullable=False, default=0)
    extra_price_paise = Column(Integer, nullable=False, default=45000)
    includes_home_pickup_snapshot = Column(Boolean, nullable=False, default=False)
    includes_theory_snapshot = Column(Boolean, nullable=False, default=False)
    includes_licence_assistance_snapshot = Column(Boolean, nullable=False, default=False)
    includes_rto_booking_snapshot = Column(Boolean, nullable=False, default=False)
    includes_test_car_snapshot = Column(Boolean, nullable=False, default=False)

    payment_plan = Column(String(32), nullable=False, default="half_split")  # full | half_split | installments
    status = Column(String(32), nullable=False, default="active")  # active | completed | cancelled | paused
    enrolled_on = Column(Date, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    learner = relationship("Learner", back_populates="enrollments")
    invoices = relationship("Invoice", back_populates="enrollment")


class Document(OfficeBase):
    __tablename__ = "office_documents"

    id = Column(String(32), primary_key=True)
    learner_id = Column(String(32), ForeignKey("office_learners.id", ondelete="CASCADE"), nullable=False, index=True)
    doc_type = Column(String(40), nullable=False)
    # id_proof | address_proof | photo | existing_ll | existing_dl | enrollment_signature | enrollment_form
    title = Column(String(160), nullable=False, default="")
    status = Column(String(32), nullable=False, default="received")  # missing | received | verified | rejected
    file_name = Column(String(255), nullable=True)
    mime_type = Column(String(120), nullable=True)
    size_bytes = Column(Integer, nullable=True)
    storage_path = Column(String(500), nullable=True)
    signature_data_url = Column(Text, nullable=True)  # data:image/png;base64,... for digital enrollment signatures
    signed_at = Column(DateTime(timezone=True), nullable=True)
    verified_by = Column(String(64), nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    learner = relationship("Learner", back_populates="documents")


class Invoice(OfficeBase):
    __tablename__ = "office_invoices"
    __table_args__ = (
        CheckConstraint("total_paise >= 0", name="ck_office_inv_total_nonneg"),
        CheckConstraint("paid_paise >= 0", name="ck_office_inv_paid_nonneg"),
        CheckConstraint("due_paise >= 0", name="ck_office_inv_due_nonneg"),
    )

    id = Column(String(32), primary_key=True)
    invoice_number = Column(String(64), nullable=False, unique=True, index=True)
    learner_id = Column(String(32), ForeignKey("office_learners.id", ondelete="RESTRICT"), nullable=False, index=True)
    enrollment_id = Column(String(32), ForeignKey("office_enrollments.id", ondelete="SET NULL"), nullable=True, index=True)
    issue_date = Column(Date, nullable=False, index=True)
    due_date = Column(Date, nullable=True)
    subtotal_paise = Column(Integer, nullable=False, default=0)  # taxable school charges before discount/GST
    discount_paise = Column(Integer, nullable=False, default=0)
    gst_rate_bps = Column(Integer, nullable=False, default=1800)
    gst_inclusive = Column(Boolean, nullable=False, default=False)
    gst_paise = Column(Integer, nullable=False, default=0)
    govt_fee_paise = Column(Integer, nullable=False, default=0)  # pass-through, never counted as school income
    total_paise = Column(Integer, nullable=False, default=0)
    paid_paise = Column(Integer, nullable=False, default=0)
    due_paise = Column(Integer, nullable=False, default=0)
    status = Column(String(32), nullable=False, default="unpaid")  # unpaid | partial | paid | void
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    learner = relationship("Learner", back_populates="invoices")
    enrollment = relationship("Enrollment", back_populates="invoices")
    items = relationship("InvoiceItem", back_populates="invoice", cascade="all, delete-orphan")
    payments = relationship("Payment", back_populates="invoice", cascade="all, delete-orphan")


class InvoiceItem(OfficeBase):
    __tablename__ = "office_invoice_items"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_office_item_qty_pos"),
        CheckConstraint("unit_price_paise >= 0", name="ck_office_item_unit_nonneg"),
        CheckConstraint("amount_paise >= 0", name="ck_office_item_amt_nonneg"),
        UniqueConstraint("source_lesson_id", name="uq_office_item_source_lesson"),
    )

    id = Column(String(32), primary_key=True)
    invoice_id = Column(String(32), ForeignKey("office_invoices.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(32), nullable=False)
    # course | extra_lesson | refresher | licence_service | govt_fee
    description = Column(String(255), nullable=False)
    quantity = Column(Integer, nullable=False, default=1)
    unit_price_paise = Column(Integer, nullable=False)
    amount_paise = Column(Integer, nullable=False)
    is_govt_fee = Column(Boolean, nullable=False, default=False)
    is_taxable = Column(Boolean, nullable=False, default=True)
    source_lesson_id = Column(String(64), nullable=True, index=True)  # unique per imported extra/refresher
    course_code_ref = Column(String(32), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    invoice = relationship("Invoice", back_populates="items")


class Payment(OfficeBase):
    __tablename__ = "office_payments"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_office_payment_amt_pos"),
        UniqueConstraint("idempotency_key", name="uq_office_payment_idem"),
    )

    id = Column(String(32), primary_key=True)
    invoice_id = Column(String(32), ForeignKey("office_invoices.id", ondelete="RESTRICT"), nullable=False, index=True)
    learner_id = Column(String(32), ForeignKey("office_learners.id", ondelete="RESTRICT"), nullable=False, index=True)
    receipt_number = Column(String(64), nullable=False, unique=True)
    amount_paise = Column(Integer, nullable=False)
    method = Column(String(24), nullable=False)  # cash | upi | card
    reference = Column(String(120), nullable=True)
    received_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    recorded_by = Column(String(64), nullable=False)
    idempotency_key = Column(String(128), nullable=True)
    notes = Column(Text, nullable=True)

    invoice = relationship("Invoice", back_populates="payments")


class IdempotencyRecord(OfficeBase):
    __tablename__ = "office_idempotency_keys"
    __table_args__ = (
        Index("ix_office_idem_lookup", "key", "method", "path", unique=True),
    )

    id = Column(String(32), primary_key=True)
    key = Column(String(128), nullable=False)
    method = Column(String(16), nullable=False)
    path = Column(String(255), nullable=False)
    status_code = Column(Integer, nullable=False)
    response_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class RazorpayOrder(OfficeBase):
    """Tracks Razorpay Test Mode payment attempts against an existing invoice."""
    __tablename__ = "office_razorpay_orders"
    __table_args__ = (
        CheckConstraint("amount_paise >= 100", name="ck_office_rzp_order_min_amt"),
        UniqueConstraint("razorpay_order_id", name="uq_office_rzp_order_id"),
        UniqueConstraint("razorpay_payment_id", name="uq_office_rzp_payment_id"),
        UniqueConstraint("idempotency_key", name="uq_office_rzp_idem"),
    )

    id = Column(String(32), primary_key=True)
    razorpay_order_id = Column(String(64), nullable=False, index=True)
    razorpay_payment_id = Column(String(64), nullable=True, index=True)
    invoice_id = Column(String(32), ForeignKey("office_invoices.id", ondelete="RESTRICT"), nullable=False, index=True)
    learner_id = Column(String(32), ForeignKey("office_learners.id", ondelete="RESTRICT"), nullable=False, index=True)
    amount_paise = Column(Integer, nullable=False)
    currency = Column(String(8), nullable=False, default="INR")
    status = Column(String(32), nullable=False, default="created")  # created | authorized | captured | failed | reconciled
    mode = Column(String(16), nullable=False, default="test")
    idempotency_key = Column(String(128), nullable=True)
    payment_id = Column(String(32), ForeignKey("office_payments.id", ondelete="SET NULL"), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


# --- Instructor Payroll Tables (reuse Operations instructors/lessons via IDs) ---
class InstructorRateHistory(OfficeBase):
    __tablename__ = "office_payroll_rate_history"
    __table_args__ = (
        CheckConstraint("new_rate_paise >= 0", name="ck_office_payroll_rate_nonneg"),
    )

    id = Column(String(32), primary_key=True)
    instructor_id = Column(String(32), nullable=False, index=True)
    old_rate_paise = Column(Integer, nullable=False, default=0)
    new_rate_paise = Column(Integer, nullable=False)
    effective_date = Column(Date, nullable=False, index=True)
    changed_by = Column(String(64), nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class InstructorLessonEarning(OfficeBase):
    __tablename__ = "office_payroll_lesson_earnings"
    __table_args__ = (
        UniqueConstraint("lesson_id", name="uq_office_payroll_earning_lesson"),
        CheckConstraint("actual_minutes > 0", name="ck_office_payroll_earning_min_pos"),
        CheckConstraint("earnings_paise >= 0", name="ck_office_payroll_earning_nonneg"),
    )

    id = Column(String(32), primary_key=True)
    lesson_id = Column(String(64), nullable=False, index=True)
    instructor_id = Column(String(32), nullable=False, index=True)
    learner_id = Column(String(32), nullable=True, index=True)
    lesson_date = Column(Date, nullable=False, index=True)
    kind = Column(String(32), nullable=False, default="road")
    actual_minutes = Column(Integer, nullable=False)
    hourly_rate_paise_snapshot = Column(Integer, nullable=False)
    earnings_paise = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class InstructorPayment(OfficeBase):
    __tablename__ = "office_payroll_payments"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_office_payroll_pay_amt_pos"),
        UniqueConstraint("reference_number", name="uq_office_payroll_pay_ref"),
        UniqueConstraint("provider_payout_id", name="uq_office_payroll_pay_provider"),
        UniqueConstraint("idempotency_key", name="uq_office_payroll_pay_idem"),
    )

    id = Column(String(32), primary_key=True)
    reference_number = Column(String(64), nullable=False, index=True)
    instructor_id = Column(String(32), nullable=False, index=True)
    amount_paise = Column(Integer, nullable=False)
    method = Column(String(32), nullable=False, default="simulated_bank")
    # simulated_bank | simulated_upi | razorpayx_test | bank_transfer
    mode = Column(String(24), nullable=False, default="simulated")  # simulated | razorpayx_test
    status = Column(String(24), nullable=False, default="paid", index=True)
    # pending | processing | paid | failed | reversed
    provider_payout_id = Column(String(80), nullable=True, index=True)
    masked_account = Column(String(64), nullable=False, default="HDFC •••• ••0021")
    payment_date = Column(Date, nullable=False, index=True)
    paid_by = Column(String(64), nullable=False)
    idempotency_key = Column(String(128), nullable=True)
    notes = Column(Text, nullable=True)
    failure_reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    allocations = relationship("InstructorPaymentAllocation", back_populates="payment", cascade="all, delete-orphan")


class InstructorPaymentAllocation(OfficeBase):
    __tablename__ = "office_payroll_allocations"
    __table_args__ = (
        CheckConstraint("allocated_paise > 0", name="ck_office_payroll_alloc_pos"),
    )

    id = Column(String(32), primary_key=True)
    payment_id = Column(String(32), ForeignKey("office_payroll_payments.id", ondelete="CASCADE"), nullable=False, index=True)
    earning_id = Column(String(32), ForeignKey("office_payroll_lesson_earnings.id", ondelete="CASCADE"), nullable=False, index=True)
    allocated_paise = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    payment = relationship("InstructorPayment", back_populates="allocations")


class PayrollAuditLog(OfficeBase):
    __tablename__ = "office_payroll_audit_logs"

    id = Column(String(32), primary_key=True)
    instructor_id = Column(String(32), nullable=False, index=True)
    action = Column(String(48), nullable=False)
    # rate_updated | payout_initiated | payout_paid | payout_failed | payout_reversed | earnings_synced
    actor_user_id = Column(String(64), nullable=False)
    details_json = Column(Text, nullable=False, default="{}")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
