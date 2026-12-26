import uuid
from datetime import date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Header, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, can_access_learner, get_current_user, require_roles
from app.features.support.adapters.provider import get_office_adapter, get_operations_adapter
from app.features.support.models import DrivingTestAttempt, LearnerReview, LicenceCase
from app.features.support.routers.licences import compute_ll_dates
from app.features.support.services.alerts_helper import IST, upsert_notification

router = APIRouter(tags=["support:rto-tests"])

TestResult = Literal["scheduled", "passed", "failed", "missed", "cancelled"]


class RtoScheduleRequest(CamelModel):
    learner_id: str
    test_date: date
    test_time: str = "10:00"
    rto_reference: str | None = None
    vehicle_id: str | None = None


class RtoResultRequest(CamelModel):
    result: TestResult
    examiner_notes: str | None = None
    recommended_extra_lessons: int = 0
    recommended_next_course: str | None = None


class ReviewCreate(CamelModel):
    learner_id: str
    attempt_id: str | None = None
    rating: int
    comment: str | None = None
    next_course_interest: str | None = None


def _attempt_out(a: DrivingTestAttempt) -> dict:
    return {
        "id": a.id,
        "licenceCaseId": a.licence_case_id,
        "learnerId": a.learner_id,
        "attemptNo": a.attempt_no,
        "testDate": a.test_date.isoformat(),
        "testTime": a.test_time,
        "rtoReference": a.rto_reference,
        "practisedVehicleId": a.practised_vehicle_id,
        "reservedVehicleId": a.reserved_vehicle_id,
        "vehicleReservationStatus": a.vehicle_reservation_status,
        "reservationBookingId": a.reservation_booking_id,
        "result": a.result,
        "recommendedExtraLessons": a.recommended_extra_lessons,
        "recommendedNextCourse": a.recommended_next_course,
        "examinerNotes": a.examiner_notes,
    }


@router.get("/attempts")
def list_attempts_for_reports(
    from_date: date | None = Query(default=None, alias="from"),
    to_date: date | None = Query(default=None, alias="to"),
    learner_id: str | None = Query(default=None, alias="learnerId"),
    db: Session = Depends(get_db),
):
    """Integration API for Atharv's first-attempt pass-rate calculation."""
    q = db.query(DrivingTestAttempt)
    if from_date:
        q = q.filter(DrivingTestAttempt.test_date >= from_date)
    if to_date:
        q = q.filter(DrivingTestAttempt.test_date <= to_date)
    if learner_id:
        q = q.filter(DrivingTestAttempt.learner_id == learner_id)
    return [_attempt_out(a) for a in q.order_by(DrivingTestAttempt.test_date.desc(), DrivingTestAttempt.attempt_no.desc()).all()]


@router.get("/rto-tests")
def list_rto_tests(
    learner_id: str | None = Query(default=None, alias="learnerId"),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    q = db.query(DrivingTestAttempt)
    if learner_id:
        if not can_access_learner(user, learner_id):
            raise AppError(403, "FORBIDDEN", "Not allowed to view this learner's RTO tests")
        q = q.filter(DrivingTestAttempt.learner_id == learner_id)
    rows = q.order_by(DrivingTestAttempt.test_date.desc(), DrivingTestAttempt.attempt_no.desc()).all()
    if user.role in ("learner", "parent"):
        rows = [r for r in rows if can_access_learner(user, r.learner_id)]
    office = get_office_adapter()
    enriched = []
    for r in rows:
        item = _attempt_out(r)
        bal = office.get_outstanding_balance(r.learner_id)
        item["pendingBalancePaise"] = bal.get("pendingBalancePaise", 0)
        enriched.append(item)
    return enriched


@router.post("/rto-tests/schedule")
def schedule_rto_test(
    payload: RtoScheduleRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    case = db.query(LicenceCase).filter(LicenceCase.learner_id == payload.learner_id).first()
    if not case:
        raise AppError(404, "LICENCE_CASE_NOT_FOUND", f"No licence case for '{payload.learner_id}'")
    if not case.ll_issue_date:
        raise AppError(422, "NO_LL_ISSUED", "Cannot schedule driving test before Learner's Licence is issued.")

    eligible_date, effective_expiry, _ = compute_ll_dates(case.ll_issue_date, case.ll_recorded_expiry_date)
    if eligible_date and payload.test_date < eligible_date:
        raise AppError(
            422,
            "LL_WAITING_PERIOD",
            f"Test date {payload.test_date} is before earliest eligible date {eligible_date} (LL issue + 30 days).",
        )
    if effective_expiry and payload.test_date > effective_expiry:
        raise AppError(
            422,
            "LL_EXPIRED",
            f"Test date {payload.test_date} is after Learner's Licence expiry {effective_expiry}.",
        )

    ops = get_operations_adapter()
    office = get_office_adapter()
    practised = case.practised_vehicle_id or ops.get_practised_vehicle(payload.learner_id)
    chosen_vehicle = payload.vehicle_id or practised
    if not chosen_vehicle:
        raise AppError(422, "NO_PRACTISED_VEHICLE", "No practised vehicle found for this learner; please select a vehicle.")

    hour_str, min_str = (payload.test_time or "10:00").split(":")[:2]
    start_dt = datetime(
        payload.test_date.year,
        payload.test_date.month,
        payload.test_date.day,
        int(hour_str),
        int(min_str),
        tzinfo=IST,
    )
    end_dt = start_dt + timedelta(hours=1)
    idem = idempotency_key or f"RTO-{payload.learner_id}-{payload.test_date.isoformat()}-{payload.test_time}-{chosen_vehicle}"

    booking = ops.reserve_rto_vehicle(
        learner_id=payload.learner_id,
        vehicle_id=chosen_vehicle,
        start_iso=start_dt.isoformat(),
        end_iso=end_dt.isoformat(),
        idempotency_key=idem,
    )

    if not booking.get("confirmed"):
        # Never mark confirmed when Operations returns a conflict
        return {
            "confirmed": False,
            "conflict": True,
            "message": booking.get("message", "Requested vehicle is unavailable."),
            "alternatives": booking.get("alternatives", []),
            "practisedVehicleId": practised,
            "pendingBalancePaise": office.get_outstanding_balance(payload.learner_id).get("pendingBalancePaise", 0),
        }

    attempt_count = db.query(DrivingTestAttempt).filter(DrivingTestAttempt.learner_id == payload.learner_id).count()
    attempt = DrivingTestAttempt(
        id=f"RTO-{uuid.uuid4().hex[:8].upper()}",
        licence_case_id=case.id,
        learner_id=payload.learner_id,
        attempt_no=attempt_count + 1,
        test_date=payload.test_date,
        test_time=payload.test_time,
        rto_reference=payload.rto_reference or case.rto_reference,
        practised_vehicle_id=practised,
        reserved_vehicle_id=chosen_vehicle,
        vehicle_reservation_status="confirmed",
        reservation_booking_id=booking.get("bookingId"),
        result="scheduled",
    )
    db.add(attempt)
    case.stage = "driving_test_scheduled"
    case.next_test_date = payload.test_date
    if payload.rto_reference:
        case.rto_reference = payload.rto_reference

    # One stable reminder per learner's current RTO appointment (moves replace the previous reminder)
    upsert_notification(
        db,
        dedupe_key=f"rto-reminder:{payload.learner_id}",
        notification_type="rto_test",
        title=f"RTO Driving Test Scheduled ({payload.test_date.isoformat()})",
        message=f"Attempt #{attempt.attempt_no} at {payload.test_time} with vehicle {chosen_vehicle}. Ref: {attempt.rto_reference or 'Pending'}.",
        learner_id=payload.learner_id,
        source_id=attempt.id,
        due_at=start_dt - timedelta(days=1),
    )

    bal = office.get_outstanding_balance(payload.learner_id).get("pendingBalancePaise", 0)
    if bal > 0:
        upsert_notification(
            db,
            dedupe_key=f"pending-fee-rto:{payload.learner_id}",
            notification_type="pending_payment",
            title="Pending fees before RTO test",
            message=f"Outstanding balance of ₹{bal / 100:,.0f} is due before your driving test.",
            learner_id=payload.learner_id,
            source_id=attempt.id,
            due_at=datetime.now(IST),
        )

    db.commit()
    db.refresh(attempt)
    return {
        "confirmed": True,
        "conflict": False,
        "attempt": _attempt_out(attempt),
        "pendingBalancePaise": bal,
    }


@router.patch("/rto-tests/{attempt_id}/result")
def record_rto_result(
    attempt_id: str,
    payload: RtoResultRequest,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    attempt = db.query(DrivingTestAttempt).filter(DrivingTestAttempt.id == attempt_id).first()
    if not attempt:
        raise AppError(404, "ATTEMPT_NOT_FOUND", f"Attempt '{attempt_id}' not found")
    case = db.query(LicenceCase).filter(LicenceCase.id == attempt.licence_case_id).first()
    assert case is not None

    attempt.result = payload.result
    attempt.examiner_notes = payload.examiner_notes
    attempt.recommended_extra_lessons = payload.recommended_extra_lessons
    attempt.recommended_next_course = payload.recommended_next_course

    if payload.result == "failed":
        case.stage = "driving_test_failed"
        attempt.recommended_extra_lessons = payload.recommended_extra_lessons or 3
        upsert_notification(
            db,
            dedupe_key=f"rto-failed:{attempt.id}",
            notification_type="rto_test",
            title="RTO test follow-up: extra practice recommended",
            message=f"Attempt #{attempt.attempt_no} did not pass. We recommend {attempt.recommended_extra_lessons} extra practice lessons before rescheduling.",
            learner_id=attempt.learner_id,
            source_id=attempt.id,
            due_at=datetime.now(IST),
        )
    elif payload.result == "passed":
        case.stage = "driving_test_passed"
        attempt.recommended_next_course = payload.recommended_next_course or "REFRESH"
        upsert_notification(
            db,
            dedupe_key=f"rto-passed-review:{attempt.id}",
            notification_type="feedback_request",
            title="Congratulations on passing your driving test!",
            message="Please share a quick review of your training experience and explore our Refresher / highway confidence course.",
            learner_id=attempt.learner_id,
            source_id=attempt.id,
            due_at=datetime.now(IST),
        )

    db.commit()
    db.refresh(attempt)
    return _attempt_out(attempt)


@router.post("/reviews", status_code=201)
def submit_review(
    payload: ReviewCreate,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    if not can_access_learner(user, payload.learner_id):
        raise AppError(403, "FORBIDDEN", "Not permitted to submit review for this learner")
    if not (1 <= payload.rating <= 5):
        raise AppError(422, "INVALID_RATING", "Rating must be between 1 and 5")
    rev = LearnerReview(
        id=f"REV-{uuid.uuid4().hex[:8].upper()}",
        learner_id=payload.learner_id,
        attempt_id=payload.attempt_id,
        rating=payload.rating,
        comment=payload.comment,
        next_course_interest=payload.next_course_interest,
    )
    db.add(rev)
    db.commit()
    return {
        "id": rev.id,
        "learnerId": rev.learner_id,
        "rating": rev.rating,
        "comment": rev.comment,
        "nextCourseInterest": rev.next_course_interest,
    }
