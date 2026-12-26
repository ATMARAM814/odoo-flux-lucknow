"""Pydantic v2 camelCase schemas for the Office module.

Conventions (Team_Integration.md):
- string IDs
- camelCase JSON fields
- integer paise (₹450 = 45000)
- ISO timestamps with offset (+05:30)
- Asia/Kolkata calendar dates (YYYY-MM-DD)
"""
from __future__ import annotations

from datetime import date, datetime
import re
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _clean_required_name(v: str) -> str:
    cleaned = (v or "").strip()
    if not cleaned:
        raise ValueError("Name cannot be empty or whitespace only.")
    return cleaned


def _validate_indian_phone(v: str) -> str:
    cleaned = (v or "").strip()
    digits = re.sub(r"\D", "", cleaned)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    if len(digits) != 10:
        raise ValueError("Please provide a valid 10-digit Indian mobile number.")
    return cleaned


def _validate_optional_email(v: Optional[str]) -> Optional[str]:
    if v is None:
        return None
    cleaned = v.strip().lower()
    if not cleaned:
        return None
    if not _EMAIL_RE.match(cleaned):
        raise ValueError("Please provide a valid email address.")
    return cleaned


def to_camel(s: str) -> str:
    parts = s.split("_")
    return parts[0] + "".join(p.capitalize() for p in parts[1:])


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


# --- Settings ---
class OfficeSettingsOut(CamelModel):
    id: str
    gst_rate_bps: int
    gst_inclusive: bool
    extra_lesson_price_paise: int
    school_name: str
    school_address: str
    school_gstin: str
    updated_at: datetime


class OfficeSettingsUpdate(CamelModel):
    gst_rate_bps: Optional[int] = Field(default=None, ge=0, le=5000)
    gst_inclusive: Optional[bool] = None
    extra_lesson_price_paise: Optional[int] = Field(default=None, ge=0)
    school_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    school_address: Optional[str] = Field(default=None, max_length=255)
    school_gstin: Optional[str] = Field(default=None, max_length=32)


# --- Enquiries ---
EnquirySource = Literal["call", "walk_in", "whatsapp"]
EnquiryStage = Literal[
    "new",
    "contacted",
    "trial_requested",
    "trial_completed",
    "converted",
    "closed",
]
VehicleType = Literal["car", "scooter"]


class EnquiryEventOut(CamelModel):
    id: str
    event_type: str
    from_stage: Optional[str] = None
    to_stage: Optional[str] = None
    note: Optional[str] = None
    actor_user_id: Optional[str] = None
    created_at: datetime


class EnquiryCreate(CamelModel):
    source: EnquirySource = "call"
    student_name: str = Field(..., min_length=1, max_length=160)
    age: Optional[int] = Field(default=None, ge=16, le=95)
    phone: str = Field(..., min_length=7, max_length=32)
    email: Optional[str] = Field(default=None, max_length=160)
    address: Optional[str] = None
    preferred_vehicle_type: VehicleType = "car"
    has_ll: bool = False
    ll_status: Optional[str] = None
    preferred_lesson_time: Optional[str] = None
    pickup_location: Optional[str] = None
    instructor_preference: Optional[str] = None
    trial_required: bool = False
    follow_up_date: Optional[date] = None
    enquiry_date: Optional[date] = None
    notes: Optional[str] = None
    create_learner: bool = True
    force_new_learner: bool = False  # explicitly allow siblings sharing a phone number

    @field_validator("student_name")
    @classmethod
    def _val_student_name(cls, v: str) -> str:
        return _clean_required_name(v)

    @field_validator("phone")
    @classmethod
    def _val_phone(cls, v: str) -> str:
        return _validate_indian_phone(v)

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: Optional[str]) -> Optional[str]:
        return _validate_optional_email(v)


class EnquiryUpdate(CamelModel):
    source: Optional[EnquirySource] = None
    stage: Optional[EnquiryStage] = None
    student_name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    age: Optional[int] = Field(default=None, ge=16, le=95)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=32)
    email: Optional[str] = Field(default=None, max_length=160)
    address: Optional[str] = None
    preferred_vehicle_type: Optional[VehicleType] = None
    has_ll: Optional[bool] = None
    ll_status: Optional[str] = None
    preferred_lesson_time: Optional[str] = None
    pickup_location: Optional[str] = None
    instructor_preference: Optional[str] = None
    trial_required: Optional[bool] = None
    trial_booking_id: Optional[str] = None
    trial_notes: Optional[str] = None
    follow_up_date: Optional[date] = None
    notes: Optional[str] = None


class EnquiryTrialRequest(CamelModel):
    start: datetime
    end: datetime
    vehicle_id: Optional[str] = None
    instructor_id: Optional[str] = None
    pickup: Optional[str] = None
    notes: Optional[str] = None


class EnquiryOut(CamelModel):
    id: str
    learner_id: Optional[str] = None
    source: str
    stage: str
    student_name: str
    age: Optional[int] = None
    phone: str
    email: Optional[str] = None
    address: Optional[str] = None
    preferred_vehicle_type: str
    has_ll: bool
    ll_status: Optional[str] = None
    preferred_lesson_time: Optional[str] = None
    pickup_location: Optional[str] = None
    instructor_preference: Optional[str] = None
    trial_required: bool
    trial_booking_id: Optional[str] = None
    trial_notes: Optional[str] = None
    follow_up_date: Optional[date] = None
    enquiry_date: date
    notes: Optional[str] = None
    converted_enrollment_id: Optional[str] = None
    duplicate_phone_warning: bool = False
    matching_learner_ids: list[str] = Field(default_factory=list)
    events: list[EnquiryEventOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


# --- Learners / Students ---
class LearnerCreate(CamelModel):
    id: Optional[str] = None
    name: str = Field(..., min_length=1, max_length=160)
    age: Optional[int] = Field(default=None, ge=16, le=95)
    phone: str = Field(..., min_length=7, max_length=32)
    email: Optional[str] = None
    address: Optional[str] = None
    pickup_location: Optional[str] = None
    preferred_time: Optional[str] = None
    preferred_vehicle_type: Optional[VehicleType] = "car"
    instructor_preference: Optional[str] = None
    has_ll: bool = False
    ll_number: Optional[str] = None
    has_dl: bool = False
    dl_number: Optional[str] = None
    guardian_name: Optional[str] = None
    guardian_phone: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("name")
    @classmethod
    def _val_name(cls, v: str) -> str:
        return _clean_required_name(v)

    @field_validator("phone")
    @classmethod
    def _val_phone(cls, v: str) -> str:
        return _validate_indian_phone(v)

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: Optional[str]) -> Optional[str]:
        return _validate_optional_email(v)


class LearnerUpdate(CamelModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    age: Optional[int] = Field(default=None, ge=16, le=95)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=32)
    email: Optional[str] = None
    address: Optional[str] = None
    pickup_location: Optional[str] = None
    preferred_time: Optional[str] = None
    preferred_vehicle_type: Optional[VehicleType] = None
    instructor_preference: Optional[str] = None
    has_ll: Optional[bool] = None
    ll_number: Optional[str] = None
    has_dl: Optional[bool] = None
    dl_number: Optional[str] = None
    guardian_name: Optional[str] = None
    guardian_phone: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("name")
    @classmethod
    def _val_name(cls, v: Optional[str]) -> Optional[str]:
        return _clean_required_name(v) if v is not None else None

    @field_validator("phone")
    @classmethod
    def _val_phone(cls, v: Optional[str]) -> Optional[str]:
        return _validate_indian_phone(v) if v is not None else None

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: Optional[str]) -> Optional[str]:
        return _validate_optional_email(v)


class ParentLinkCreate(CamelModel):
    parent_user_id: str = Field(..., min_length=1, max_length=64)
    learner_id: str = Field(..., min_length=1, max_length=32)
    parent_name: str = ""
    parent_phone: Optional[str] = None
    relationship_label: str = "Guardian"
    verified: bool = True


class ParentLinkRequestCreate(CamelModel):
    parent_user_id: str = Field(..., min_length=1, max_length=64)
    relationship_label: str = "Guardian"


class ParentSearchOut(CamelModel):
    user_id: str
    name: str
    email: str
    phone: Optional[str] = None


class ParentLinkOut(CamelModel):
    id: str
    parent_user_id: str
    learner_id: str
    parent_name: str
    parent_phone: Optional[str] = None
    relationship_label: str
    verified: bool
    created_at: datetime
    learner_name: Optional[str] = None
    learner_email: Optional[str] = None
    learner_phone: Optional[str] = None


# Shared integration shape: GET /office/learners/{id}
class LearnerOut(CamelModel):
    id: str
    name: str
    age: Optional[int] = None
    phone: str
    email: Optional[str] = None
    address: Optional[str] = None
    pickup: Optional[str] = None
    pickup_location: Optional[str] = None
    preferred_time: Optional[str] = None
    preferred_vehicle_type: Optional[str] = None
    preference: Optional[str] = None
    instructor_preference: Optional[str] = None
    document_status: str
    has_ll: bool
    ll_number: Optional[str] = None
    has_dl: bool
    dl_number: Optional[str] = None
    guardian_name: Optional[str] = None
    guardian_phone: Optional[str] = None
    notes: Optional[str] = None
    linked_parent_user_ids: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


# --- Courses ---
class CourseCreate(CamelModel):
    code: str = Field(..., min_length=2, max_length=32)
    name: str = Field(..., min_length=2, max_length=120)
    description: str = ""
    vehicle_type: VehicleType
    price_paise: int = Field(..., ge=0)
    included_lessons: int = Field(default=0, ge=0)
    duration_min: int = Field(..., gt=0, le=240)
    simulator_count: int = Field(default=0, ge=0)
    includes_home_pickup: bool = False
    includes_theory: bool = False
    includes_licence_assistance: bool = False
    includes_rto_booking: bool = False
    includes_test_car: bool = False
    requires_existing_licence: bool = False
    is_pay_per_lesson: bool = False
    extra_price_paise: int = Field(default=45000, ge=0)
    is_active: bool = True


class CourseUpdate(CamelModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    description: Optional[str] = None
    vehicle_type: Optional[VehicleType] = None
    price_paise: Optional[int] = Field(default=None, ge=0)
    included_lessons: Optional[int] = Field(default=None, ge=0)
    duration_min: Optional[int] = Field(default=None, gt=0, le=240)
    simulator_count: Optional[int] = Field(default=None, ge=0)
    includes_home_pickup: Optional[bool] = None
    includes_theory: Optional[bool] = None
    includes_licence_assistance: Optional[bool] = None
    includes_rto_booking: Optional[bool] = None
    includes_test_car: Optional[bool] = None
    requires_existing_licence: Optional[bool] = None
    is_pay_per_lesson: Optional[bool] = None
    extra_price_paise: Optional[int] = Field(default=None, ge=0)
    is_active: Optional[bool] = None


class CourseOut(CamelModel):
    id: str
    code: str
    name: str
    description: str
    vehicle_type: str
    price_paise: int
    included_lessons: int
    duration_min: int
    simulator_count: int
    includes_home_pickup: bool
    includes_theory: bool
    includes_licence_assistance: bool
    includes_rto_booking: bool
    includes_test_car: bool
    requires_existing_licence: bool
    is_pay_per_lesson: bool
    extra_price_paise: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


# --- Enrollments ---
PaymentPlan = Literal["full", "half_split", "installments"]


class EnrollmentCreate(CamelModel):
    learner_id: str
    course_code: str
    source_enquiry_id: Optional[str] = None
    payment_plan: PaymentPlan = "half_split"
    enrolled_on: Optional[date] = None
    existing_licence_confirmed: bool = False
    create_invoice: bool = True
    discount_paise: int = Field(default=0, ge=0)
    govt_fee_paise: int = Field(default=0, ge=0)
    notes: Optional[str] = None


class ConvertEnquiryRequest(CamelModel):
    course_code: str
    payment_plan: PaymentPlan = "half_split"
    enrolled_on: Optional[date] = None
    existing_licence_confirmed: bool = False
    create_invoice: bool = True
    discount_paise: int = Field(default=0, ge=0)
    govt_fee_paise: int = Field(default=0, ge=0)
    notes: Optional[str] = None


class EnrollmentOut(CamelModel):
    id: str
    learner_id: str
    course_id: str
    course_code: str
    course_name: str
    source_enquiry_id: Optional[str] = None
    vehicle_type: str
    price_paise: int
    included_lessons: int
    duration_min: int
    simulator_count: int
    extra_price_paise: int
    includes_home_pickup: bool
    includes_theory: bool
    includes_licence_assistance: bool
    includes_rto_booking: bool
    includes_test_car: bool
    payment_plan: str
    status: str
    enrolled_on: date
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime


# --- Documents ---
DocType = Literal[
    "id_proof",
    "address_proof",
    "photo",
    "existing_ll",
    "existing_dl",
    "enrollment_signature",
    "enrollment_form",
]
DocStatus = Literal["missing", "received", "verified", "rejected"]


class DocumentVerifyRequest(CamelModel):
    status: Literal["received", "verified", "rejected"]
    notes: Optional[str] = None
    admin_signature_data_url: Optional[str] = None


class SignatureCreate(CamelModel):
    signature_data_url: str = Field(..., min_length=20)
    signer_name: Optional[str] = None
    notes: Optional[str] = None


class DocumentOut(CamelModel):
    id: str
    learner_id: str
    doc_type: str
    title: str
    status: str
    file_name: Optional[str] = None
    mime_type: Optional[str] = None
    size_bytes: Optional[int] = None
    has_file: bool = False
    signature_data_url: Optional[str] = None
    signed_at: Optional[datetime] = None
    verified_by: Optional[str] = None
    verified_at: Optional[datetime] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime


# --- Billing / Invoices / Payments ---
ItemCategory = Literal["course", "extra_lesson", "refresher", "licence_service", "govt_fee"]
PaymentMethod = Literal["cash", "upi", "card"]


class InvoiceItemCreate(CamelModel):
    category: ItemCategory
    description: str = Field(..., min_length=1, max_length=255)
    quantity: int = Field(default=1, gt=0)
    unit_price_paise: int = Field(..., ge=0)
    is_govt_fee: Optional[bool] = None
    is_taxable: Optional[bool] = None
    source_lesson_id: Optional[str] = None
    course_code_ref: Optional[str] = None


class InvoiceItemOut(CamelModel):
    id: str
    invoice_id: str
    category: str
    description: str
    quantity: int
    unit_price_paise: int
    amount_paise: int
    is_govt_fee: bool
    is_taxable: bool
    source_lesson_id: Optional[str] = None
    course_code_ref: Optional[str] = None
    created_at: datetime


class PaymentCreate(CamelModel):
    amount_paise: int = Field(..., gt=0)
    method: PaymentMethod
    reference: Optional[str] = Field(default=None, max_length=120)
    received_at: Optional[datetime] = None
    notes: Optional[str] = None


class PaymentOut(CamelModel):
    id: str
    invoice_id: str
    learner_id: str
    receipt_number: str
    amount_paise: int
    method: str
    reference: Optional[str] = None
    received_at: datetime
    recorded_by: str
    notes: Optional[str] = None


class InvoiceCreate(CamelModel):
    learner_id: str
    enrollment_id: Optional[str] = None
    issue_date: Optional[date] = None
    due_date: Optional[date] = None
    discount_paise: int = Field(default=0, ge=0)
    gst_rate_bps: Optional[int] = Field(default=None, ge=0, le=5000)
    gst_inclusive: Optional[bool] = None
    items: list[InvoiceItemCreate] = Field(default_factory=list)
    notes: Optional[str] = None


class InvoiceOut(CamelModel):
    id: str
    invoice_number: str
    learner_id: str
    learner_name: Optional[str] = None
    enrollment_id: Optional[str] = None
    issue_date: date
    due_date: Optional[date] = None
    subtotal_paise: int
    discount_paise: int
    gst_rate_bps: int
    gst_inclusive: bool
    gst_paise: int
    govt_fee_paise: int
    total_paise: int
    paid_paise: int
    due_paise: int
    status: str
    notes: Optional[str] = None
    items: list[InvoiceItemOut] = Field(default_factory=list)
    payments: list[PaymentOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class BalanceOut(CamelModel):
    enrollment_id: Optional[str] = None
    learner_id: Optional[str] = None
    total_paise: int
    paid_paise: int
    due_paise: int
    govt_fee_paise: int
    invoice_count: int
    has_pending_dues: bool


class ChargeSyncRequest(CamelModel):
    learner_id: Optional[str] = None
    from_date: Optional[date] = None
    to_date: Optional[date] = None


class ChargeSyncResult(CamelModel):
    scanned_lessons: int
    imported_count: int
    skipped_duplicates: int
    skipped_non_billable: int
    imported_items: list[dict[str, Any]] = Field(default_factory=list)
    peer_error: Optional[str] = None


# --- Payroll ---
class InstructorPayrollRow(CamelModel):
    instructor_id: str
    instructor_name: str
    hourly_rate_paise: int
    completed_lesson_count: int
    excluded_lesson_count: int
    total_actual_minutes: int
    total_hours: float
    earnings_paise: int
    lessons: list[dict[str, Any]] = Field(default_factory=list)


class PayrollReportOut(CamelModel):
    from_date: date
    to_date: date
    total_minutes: int
    total_hours: float
    total_earnings_paise: int
    instructors: list[InstructorPayrollRow]
    peer_source: str
    peer_error: Optional[str] = None


# --- Owner Analytics / Reports ---
class OwnerReportOut(CamelModel):
    period: str
    from_date: date
    to_date: date
    total_enquiries: int
    converted_enquiries: int
    conversion_rate_percent: Optional[float] = None
    active_learners: int
    new_enrollments: int
    total_billed_paise: int
    school_income_billed_paise: int
    total_collected_paise: int
    govt_fee_pass_through_paise: int
    outstanding_balance_paise: int
    gst_billed_paise: int
    income_by_course: list[dict[str, Any]]
    income_by_category: list[dict[str, Any]]
    unpaid_learners: list[dict[str, Any]]
    instructor_payroll_paise: int
    fleet_running_costs_paise: int
    fleet_breakdown_count: int
    fleet_costs_by_vehicle: list[dict[str, Any]]
    first_attempt_total: int
    first_attempt_passed: int
    first_attempt_pass_rate_percent: Optional[float] = None
    peer_errors: dict[str, str] = Field(default_factory=dict)
    peer_source: str
