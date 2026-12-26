import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, require_roles
from app.features.support.adapters.provider import get_operations_adapter
from app.features.support.models import TrafficFine, Vehicle
from app.features.support.services.alerts_helper import IST

router = APIRouter(tags=["support:fines"])

FineStatus = Literal["unpaid", "disputed", "paid", "waived"]


class FineCreate(CamelModel):
    vehicle_id: str
    fine_datetime: datetime
    reason: str
    amount_paise: int
    reference_number: str
    driver_name: str | None = None
    document_name: str | None = None
    review_notes: str | None = None


class FineUpdate(CamelModel):
    status: FineStatus | None = None
    review_notes: str | None = None
    needs_manual_review: bool | None = None


class FineOut(CamelModel):
    id: str
    vehicle_id: str
    registration_number: str
    fine_datetime: datetime
    reason: str
    amount_paise: int
    reference_number: str
    status: str
    document_name: str | None = None
    driver_lookup_status: str
    matched_lesson_id: str | None = None
    matched_learner_id: str | None = None
    matched_learner_name: str | None = None
    matched_instructor_id: str | None = None
    matched_instructor_name: str | None = None
    actual_driver_id: str | None = None
    actual_driver_name: str | None = None
    needs_manual_review: bool
    review_notes: str | None = None
    reported_by_user_id: str | None = None
    reported_by_name: str | None = None
    created_at: datetime | None = None


@router.get("/fines", response_model=list[FineOut])
def list_fines(
    vehicle_id: str | None = Query(default=None, alias="vehicleId"),
    needs_review: bool | None = Query(default=None, alias="needsManualReview"),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_roles("admin", "staff", "instructor")),
):
    q = db.query(TrafficFine)
    if user.role == "instructor":
        # Instructors see ONLY their own reported fines
        q = q.filter(TrafficFine.reported_by_user_id == user.user_id)
    if vehicle_id:
        q = q.filter(TrafficFine.vehicle_id == vehicle_id)
    if needs_review is not None:
        q = q.filter(TrafficFine.needs_manual_review == needs_review)
    return q.order_by(TrafficFine.fine_datetime.desc()).all()


@router.post("/fines", response_model=FineOut, status_code=201)
def create_fine(
    payload: FineCreate,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_roles("instructor")),
):
    if payload.amount_paise < 0:
        raise AppError(422, "INVALID_AMOUNT", "Fine amount cannot be negative")
    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not vehicle:
        raise AppError(404, "VEHICLE_NOT_FOUND", f"Vehicle '{payload.vehicle_id}' not found")
    ref = payload.reference_number.strip().upper()
    if db.query(TrafficFine).filter(TrafficFine.reference_number == ref).first():
        raise AppError(409, "FINE_EXISTS", f"Fine reference '{ref}' already recorded")

    dt = payload.fine_datetime
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=IST)

    # Call Rutraj's driving-history lookup API (never assign blindly from scheduled lessons)
    lookup = get_operations_adapter().lookup_driver(vehicle.id, dt.isoformat())
    lookup_status = lookup.get("status", "unknown")
    needs_review = lookup_status != "matched"

    reported_driver = payload.driver_name.strip() if payload.driver_name and payload.driver_name.strip() else None
    actual_driver_name = lookup.get("actualDriverName") or reported_driver

    fine = TrafficFine(
        id=f"FINE-{uuid.uuid4().hex[:8].upper()}",
        vehicle_id=vehicle.id,
        registration_number=vehicle.registration_number,
        fine_datetime=dt,
        reason=payload.reason.strip(),
        amount_paise=payload.amount_paise,
        reference_number=ref,
        status="unpaid",
        document_name=payload.document_name,
        driver_lookup_status=lookup_status,
        matched_lesson_id=lookup.get("lessonId"),
        matched_learner_id=lookup.get("learnerId"),
        matched_learner_name=lookup.get("learnerName"),
        matched_instructor_id=lookup.get("instructorId"),
        matched_instructor_name=lookup.get("instructorName"),
        actual_driver_id=lookup.get("actualDriverId"),
        actual_driver_name=actual_driver_name,
        needs_manual_review=needs_review,
        review_notes=payload.review_notes or (f"Reported driver: {reported_driver}" if reported_driver and needs_review else lookup.get("reason")),
        reported_by_user_id=user.user_id,
        reported_by_name=f"{user.name} ({user.instructor_id})" if user.instructor_id else user.name,
    )
    db.add(fine)
    db.commit()
    db.refresh(fine)
    return fine


@router.patch("/fines/{fine_id}", response_model=FineOut)
def update_fine(
    fine_id: str,
    payload: FineUpdate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin")),
):
    fine = db.query(TrafficFine).filter(TrafficFine.id == fine_id).first()
    if not fine:
        raise AppError(404, "FINE_NOT_FOUND", f"Fine '{fine_id}' not found")
    updates = payload.model_dump(exclude_unset=True)
    if fine.status == "paid" and updates.get("status") and updates["status"] != "paid":
        raise AppError(409, "FINE_ALREADY_PAID", "A paid traffic fine cannot be reverted to unpaid.")
    for k, v in updates.items():
        setattr(fine, k, v)
    db.commit()
    db.refresh(fine)
    return fine
