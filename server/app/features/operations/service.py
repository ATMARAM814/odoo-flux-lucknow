"""Core business logic for FirstGear Operations (Rutraj's domain)."""
from __future__ import annotations

import threading
import uuid
from datetime import datetime, timedelta
from typing import Any
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import CurrentUser
from app.core.time_utils import (
    ensure_ist,
    from_utc_naive_to_ist,
    now_ist,
    parse_iso_ist,
    to_iso_ist,
    to_utc_naive,
)
from app.features.operations.adapters import (
    FleetAdapter,
    NotificationAdapter,
    OfficeAdapter,
    get_skills_for_vehicle_type,
)
from app.features.operations.models import (
    DisruptionEvent,
    IdempotencyRecord,
    Instructor,
    InstructorLeave,
    InstructorShift,
    Lesson,
    LessonAssignmentHistory,
    LessonFeedback,
    SkillRating,
)
from app.features.operations.scheduler import (
    ACTIVE_SLOT_STATUSES,
    VEHICLE_REQUIRED_KINDS,
    check_resource_conflicts,
    default_duration_for,
    find_available_slots,
    instructor_has_shift,
    instructor_on_leave,
    suggest_alternatives,
    validate_operating_hours,
)

# Process-level mutex ensuring atomic slot checks under concurrent SQLite test threads.
# On PostgreSQL, row-level locks / SELECT ... FOR UPDATE provide multi-process safety.0000000000000000000000000000000000000000000000
_booking_lock = threading.Lock()


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8].upper()}"


def _iso_from_utc(dt: datetime | None) -> str | None:
    converted = from_utc_naive_to_ist(dt)
    return to_iso_ist(converted) if converted is not None else None


def _req_ist(dt: datetime | None) -> datetime:
    converted = from_utc_naive_to_ist(dt)
    if converted is None:
        raise ValueError("Expected non-null datetime value")
    return converted


def serialize_instructor(db: Session, ins: Instructor) -> dict[str, Any]:
    lessons = db.query(Lesson).filter(Lesson.instructor_id == ins.id).all()
    assigned = sum(1 for l in lessons if l.status == "booked")
    completed = sum(1 for l in lessons if l.status == "completed")
    minutes = sum((l.actual_minutes or 0) for l in lessons if l.status == "completed")
    shifts = [
        {
            "id": sh.id,
            "instructorId": sh.instructor_id,
            "dayOfWeek": sh.day_of_week,
            "shiftType": sh.shift_type,
            "startTime": sh.start_time,
            "endTime": sh.end_time,
            "isActive": sh.is_active,
        }
        for sh in ins.shifts
    ]
    leaves = [
        {
            "id": lv.id,
            "instructorId": lv.instructor_id,
            "leaveType": lv.leave_type,
            "start": _iso_from_utc(lv.start_dt),
            "end": _iso_from_utc(lv.end_dt),
            "reason": lv.reason,
            "status": lv.status,
        }
        for lv in ins.leaves
        if lv.status == "approved"
    ]
    return {
        "id": ins.id,
        "name": ins.name,
        "phone": ins.phone,
        "email": ins.email,
        "gender": ins.gender,
        "qualifications": ins.qualifications,
        "experienceYears": ins.experience_years,
        "vehicleTypes": list(ins.vehicle_types or []),
        "hourlyRatePaise": ins.hourly_rate_paise,
        "status": ins.status,
        "bio": ins.bio,
        "assignedLessons": assigned,
        "completedLessons": completed,
        "teachingHours": round(minutes / 60.0, 2),
        "shifts": shifts,
        "activeLeaves": leaves,
    }


def serialize_lesson(
    db: Session,
    lesson: Lesson,
    *,
    learner_map: dict[str, dict] | None = None,
    vehicle_map: dict[str, dict] | None = None,
    instructor_map: dict[str, Instructor] | None = None,
) -> dict[str, Any]:
    office = OfficeAdapter()
    fleet = FleetAdapter()

    learner_name = None
    if learner_map and lesson.learner_id in learner_map:
        learner_name = learner_map[lesson.learner_id].get("name")
    else:
        try:
            learner_name = office.get_learner(lesson.learner_id).get("name")
        except AppError:
            learner_name = lesson.learner_id

    veh_reg = None
    if lesson.vehicle_id:
        if vehicle_map and lesson.vehicle_id in vehicle_map:
            veh_reg = vehicle_map[lesson.vehicle_id].get("regNo")
        else:
            try:
                veh_reg = fleet.get_vehicle(lesson.vehicle_id).get("regNo")
            except AppError:
                veh_reg = lesson.vehicle_id

    ins_name = None
    if lesson.instructor_id:
        if instructor_map and lesson.instructor_id in instructor_map:
            ins_name = instructor_map[lesson.instructor_id].name
        else:
            ins = db.get(Instructor, lesson.instructor_id)
            ins_name = ins.name if ins else lesson.instructor_id

    has_fb = lesson.feedback is not None
    fb_out = None
    if has_fb:
        fb = lesson.feedback
        fb_out = {
            "feedbackText": fb.feedback_text,
            "weaknesses": fb.weaknesses,
            "recommendedNextPractice": fb.recommended_next_practice,
            "topicsCovered": list(fb.topics_covered or []),
            "skillRatings": [
                {
                    "skillCode": sr.skill_code,
                    "skillLabel": sr.skill_label,
                    "rating": sr.rating,
                    "practised": bool(sr.practised),
                }
                for sr in (fb.ratings or [])
            ],
        }
    return {
        "id": lesson.id,
        "learnerId": lesson.learner_id,
        "learnerName": learner_name,
        "enrollmentId": lesson.enrollment_id,
        "kind": lesson.kind,
        "start": _iso_from_utc(lesson.scheduled_start),
        "end": _iso_from_utc(lesson.scheduled_end),
        "actualStart": _iso_from_utc(lesson.actual_start),
        "actualEnd": _iso_from_utc(lesson.actual_end),
        "status": lesson.status,
        "vehicleType": lesson.vehicle_type,
        "vehicleId": lesson.vehicle_id,
        "vehicleRegNo": veh_reg,
        "instructorId": lesson.instructor_id,
        "instructorName": ins_name,
        "actualMinutes": lesson.actual_minutes,
        "attendance": lesson.attendance,
        "driverId": lesson.driver_id,
        "pickupRequired": bool(lesson.pickup_required),
        "pickup": lesson.pickup_address,
        "consumed": bool(lesson.credit_consumed),
        "chargePaise": int(lesson.charge_paise or 0),
        "billedSynced": bool(lesson.billed_synced),
        "cancelReason": lesson.cancel_reason,
        "cancelledBy": lesson.cancelled_by,
        "cancelledAt": _iso_from_utc(lesson.cancelled_at),
        "completedBy": lesson.completed_by,
        "completedAt": _iso_from_utc(lesson.completed_at),
        "disruptedByEventId": lesson.disrupted_by_event_id,
        "notes": lesson.notes,
        "hasFeedback": has_fb,
        "feedback": fb_out,
    }


def _check_idempotency(db: Session, key: str | None) -> dict[str, Any] | None:
    if not key:
        return None
    rec = db.query(IdempotencyRecord).filter(IdempotencyRecord.key == key).first()
    return rec.response_body if rec else None


def _save_idempotency(db: Session, key: str | None, endpoint: str, body: dict[str, Any], status_code: int = 200) -> None:
    if not key:
        return
    exists = db.query(IdempotencyRecord).filter(IdempotencyRecord.key == key).first()
    if exists:
        return
    db.add(
        IdempotencyRecord(
            id=_new_id("IDEM"),
            key=key,
            endpoint=endpoint,
            response_status=status_code,
            response_body=body,
        )
    )


def _record_history(
    db: Session,
    *,
    lesson_id: str,
    event_type: str,
    actor_user_id: str | None,
    reason: str | None = None,
    prev_ins: str | None = None,
    new_ins: str | None = None,
    prev_veh: str | None = None,
    new_veh: str | None = None,
    prev_start: datetime | None = None,
    prev_end: datetime | None = None,
    new_start: datetime | None = None,
    new_end: datetime | None = None,
) -> None:
    db.add(
        LessonAssignmentHistory(
            id=_new_id("HIST"),
            lesson_id=lesson_id,
            event_type=event_type,
            previous_instructor_id=prev_ins,
            new_instructor_id=new_ins,
            previous_vehicle_id=prev_veh,
            new_vehicle_id=new_veh,
            previous_start=prev_start,
            previous_end=prev_end,
            new_start=new_start,
            new_end=new_end,
            reason=reason,
            actor_user_id=actor_user_id,
        )
    )


def get_usage_summary(db: Session, learner_id: str, enrollment_id: str | None = None) -> dict[str, Any]:
    settings = get_settings()
    office = OfficeAdapter()
    enrollment = None
    if enrollment_id:
        enrollment = office.get_enrollment(enrollment_id)
    else:
        enrollments = office.list_enrollments_for_learner(learner_id)
        enrollment = next((e for e in enrollments if e.get("status") == "active"), enrollments[0] if enrollments else None)

    q = db.query(Lesson).filter(Lesson.learner_id == learner_id)
    if enrollment:
        q = q.filter((Lesson.enrollment_id == enrollment["id"]) | (Lesson.enrollment_id.is_(None)))
    lessons = q.all()

    total_included = int(enrollment["includedLessons"]) if enrollment else 0
    extra_price = int(enrollment.get("extraPricePaise", settings.extra_lesson_price_paise)) if enrollment else settings.extra_lesson_price_paise
    refresher_price = int(enrollment.get("refresherPricePaise", settings.refresher_lesson_price_paise)) if enrollment else settings.refresher_lesson_price_paise

    completed_included = sum(1 for l in lessons if l.kind == "road" and l.status == "completed")
    late_cancelled_included = sum(1 for l in lessons if l.kind == "road" and l.status == "late_cancelled" and l.credit_consumed)
    consumed = completed_included + late_cancelled_included
    reserved_future = sum(1 for l in lessons if l.kind == "road" and l.status == "booked")
    remaining = max(0, total_included - consumed)
    available = max(0, total_included - consumed - reserved_future)

    extra_completed = sum(1 for l in lessons if l.kind == "extra" and l.status == "completed")
    extra_booked = sum(1 for l in lessons if l.kind == "extra" and l.status == "booked")
    refresher_count = sum(1 for l in lessons if l.kind == "refresher" and l.status in ("booked", "completed"))

    theory_completed = sum(1 for l in lessons if l.kind == "theory" and l.status == "completed")
    theory_reserved = sum(1 for l in lessons if l.kind == "theory" and l.status == "booked")
    theory_count = theory_completed + theory_reserved

    simulator_total = int(enrollment.get("simulatorCount", 0)) if enrollment else 0
    simulator_completed = sum(1 for l in lessons if l.kind == "simulator" and l.status == "completed")
    simulator_reserved = sum(1 for l in lessons if l.kind == "simulator" and l.status == "booked")
    simulator_remaining = max(0, simulator_total - simulator_completed)
    simulator_available = max(0, simulator_total - simulator_completed - simulator_reserved)
    simulator_count = simulator_completed + simulator_reserved

    unbilled_charge = sum(int(l.charge_paise or 0) for l in lessons if l.status == "completed" and not l.billed_synced and l.charge_paise > 0)

    return {
        "learnerId": learner_id,
        "enrollmentId": enrollment["id"] if enrollment else None,
        "courseCode": enrollment.get("courseCode") if enrollment else None,
        "vehicleType": enrollment.get("vehicleType") if enrollment else None,
        "totalIncluded": total_included,
        "completedIncluded": completed_included,
        "lateCancelledIncluded": late_cancelled_included,
        "consumed": consumed,
        "reservedFuture": reserved_future,
        "remaining": remaining,
        "available": available,
        "extraCompleted": extra_completed,
        "extraBooked": extra_booked,
        "refresherCount": refresher_count,
        "theoryCount": theory_count,
        "theoryCompleted": theory_completed,
        "theoryReserved": theory_reserved,
        "simulatorCount": simulator_count,
        "simulatorTotal": simulator_total,
        "simulatorCompleted": simulator_completed,
        "simulatorReserved": simulator_reserved,
        "simulatorRemaining": simulator_remaining,
        "simulatorAvailable": simulator_available,
        "extraPricePaise": extra_price,
        "refresherPricePaise": refresher_price,
        "unbilledChargePaise": unbilled_charge,
    }


def _queue_reminder(lesson: Lesson, text: str) -> None:
    notifier = NotificationAdapter()
    start_ist = _req_ist(lesson.scheduled_start)
    due_at = (start_ist - timedelta(days=1)).isoformat()
    dedupe = lesson.reminder_dedupe_key or f"reminder:{lesson.id}"
    lesson.reminder_dedupe_key = dedupe
    notifier.send_alert(
        dedupe_key=dedupe,
        text=text,
        due_at=due_at,
        learner_id=lesson.learner_id,
    )


def create_booking(
    db: Session,
    payload: dict[str, Any],
    user: CurrentUser,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    settings = get_settings()
    office = OfficeAdapter()
    fleet = FleetAdapter()

    # Learners can only book for themselves
    if user.role == "learner" and user.learnerId != payload["learnerId"]:
        raise AppError(403, "FORBIDDEN", "Learners can only book lessons for themselves")
    if user.role == "parent":
        raise AppError(403, "FORBIDDEN", "Parents have read-only access and cannot create bookings")

    with _booking_lock:
        cached = _check_idempotency(db, idempotency_key)
        if cached:
            return cached

        start_dt = parse_iso_ist(payload["start"])
        end_dt = parse_iso_ist(payload["end"])
        validate_operating_hours(start_dt, end_dt)
        if user.role == "learner" and start_dt <= now_ist():
            raise AppError(422, "INVALID_BOOKING_TIME", "Cannot book a lesson in the past. Please choose a future time slot.")

        learner = office.get_learner(payload["learnerId"])
        enrollment = None
        if payload.get("enrollmentId"):
            enrollment = office.get_enrollment(payload["enrollmentId"])
            if enrollment["learnerId"] != learner["id"]:
                raise AppError(422, "ENROLLMENT_MISMATCH", "Enrollment does not belong to the specified learner")

        kind = payload["kind"]
        vehicle_type = payload.get("vehicleType") or (enrollment["vehicleType"] if enrollment else "car")

        # Validate duration for standard booking kinds
        actual_slot_minutes = int((end_dt - start_dt).total_seconds() // 60)
        if kind == "refresher" and actual_slot_minutes != 60:
            raise AppError(422, "INVALID_DURATION", "Refresher lessons must be exactly 60 minutes")
        if kind in ("road", "extra", "trial") and vehicle_type == "scooter" and actual_slot_minutes != 30:
            raise AppError(422, "INVALID_DURATION", "Scooter lessons must be exactly 30 minutes")
        if kind in ("road", "extra", "trial") and vehicle_type == "car" and actual_slot_minutes != 45:
            raise AppError(422, "INVALID_DURATION", "Car lessons must be exactly 45 minutes")

        # Authoritative eligibility, entitlement & server-calculated pricing guards
        charge_paise = 0
        has_dl = bool(learner.get("hasDL") or learner.get("hasDl"))
        if kind == "road":
            if not enrollment:
                raise AppError(422, "ENROLLMENT_REQUIRED", "Standard road lessons require an active enrollment")
            if enrollment.get("vehicleType") and vehicle_type != enrollment["vehicleType"]:
                raise AppError(
                    422,
                    "VEHICLE_TYPE_MISMATCH",
                    f"Your {enrollment.get('courseName') or enrollment.get('courseCode')} course covers {enrollment['vehicleType']} lessons only.",
                )
            usage = get_usage_summary(db, learner["id"], enrollment["id"])
            if usage["available"] <= 0:
                raise AppError(
                    409,
                    "ENTITLEMENTS_EXHAUSTED",
                    f"No included road lesson credits remain. Book an extra lesson (₹{usage['extraPricePaise'] // 100}) instead.",
                    details={"extraPricePaise": usage["extraPricePaise"], "usage": usage},
                )
        elif kind == "extra":
            if user.role == "learner" and not payload.get("confirmExtraCharge"):
                raise AppError(
                    422,
                    "EXTRA_CHARGE_CONFIRMATION_REQUIRED",
                    "Please review and explicitly accept the extra paid lesson charge before confirming.",
                )
            extra_price = int(enrollment.get("extraPricePaise", settings.extra_lesson_price_paise)) if enrollment else settings.extra_lesson_price_paise
            charge_paise = extra_price
        elif kind == "simulator":
            if not enrollment:
                raise AppError(422, "ENROLLMENT_REQUIRED", "Simulator sessions require an active Car or Car + Licence enrollment")
            usage = get_usage_summary(db, learner["id"], enrollment["id"])
            if usage["simulatorTotal"] <= 0:
                raise AppError(
                    422,
                    "SIMULATOR_NOT_INCLUDED",
                    "Simulator sessions are only included in Car Learner and Car + Licence courses.",
                )
            if usage["simulatorAvailable"] <= 0:
                raise AppError(
                    409,
                    "SIMULATOR_CREDITS_EXHAUSTED",
                    f"All {usage['simulatorTotal']} included simulator sessions have already been completed or reserved.",
                    details={"usage": usage},
                )
        elif kind == "theory":
            if user.role == "learner":
                if not enrollment:
                    raise AppError(422, "ENROLLMENT_REQUIRED", "Theory / Road Signs classes require an active course enrollment")
                if enrollment.get("courseCode") == "REFRESH":
                    raise AppError(422, "THEORY_NOT_INCLUDED", "Theory classes are not included in the Refresher course.")
        elif kind == "refresher":
            is_refresher_enr = bool(enrollment and enrollment.get("courseCode") == "REFRESH")
            if user.role == "learner" and not (is_refresher_enr or has_dl):
                raise AppError(
                    422,
                    "EXISTING_LICENCE_REQUIRED",
                    "Refresher lessons require an existing valid driving licence.",
                )
            if user.role == "learner" and not payload.get("confirmExtraCharge"):
                raise AppError(
                    422,
                    "EXTRA_CHARGE_CONFIRMATION_REQUIRED",
                    "Please review and explicitly accept the refresher lesson charge before confirming.",
                )
            ref_price = int(enrollment.get("refresherPricePaise", settings.refresher_lesson_price_paise)) if enrollment else settings.refresher_lesson_price_paise
            charge_paise = ref_price

        # Resolve instructor
        instructor_id = payload.get("instructorId")
        preferred_gender = payload.get("preferredGender") or (learner.get("preference") or {}).get("preferredGender")
        instructor: Instructor | None = None
        if instructor_id:
            instructor = db.get(Instructor, instructor_id)
            if not instructor or instructor.status != "active":
                raise AppError(409, "INSTRUCTOR_UNAVAILABLE", f"Instructor '{instructor_id}' is not active")
            if vehicle_type not in (instructor.vehicle_types or []):
                raise AppError(422, "INSTRUCTOR_NOT_QUALIFIED", f"Instructor '{instructor_id}' is not qualified for {vehicle_type}")
            if not instructor_has_shift(db, instructor.id, start_dt, end_dt):
                alts = suggest_alternatives(db, requested_start=start_dt, vehicle_type=vehicle_type, duration_min=actual_slot_minutes, kind=kind, preferred_gender=preferred_gender, learner_id=learner["id"])
                raise AppError(409, "OUTSIDE_INSTRUCTOR_SHIFT", f"Instructor '{instructor_id}' has no active shift covering this slot", details={"alternatives": alts})
            if instructor_on_leave(db, instructor.id, start_dt, end_dt):
                alts = suggest_alternatives(db, requested_start=start_dt, vehicle_type=vehicle_type, duration_min=actual_slot_minutes, kind=kind, preferred_gender=preferred_gender, learner_id=learner["id"])
                raise AppError(409, "INSTRUCTOR_ON_LEAVE", f"Instructor '{instructor_id}' is on leave during this slot", details={"alternatives": alts})
        else:
            candidates = find_available_slots(
                db,
                date_str=ensure_ist(start_dt).date().isoformat(),
                vehicle_type=vehicle_type,
                duration_min=actual_slot_minutes,
                kind=kind,
                preferred_gender=preferred_gender,
                vehicle_id=payload.get("vehicleId"),
                learner_id=learner["id"],
                limit=60,
            )
            match = next((c for c in candidates if c["start"] == to_iso_ist(start_dt) and c["end"] == to_iso_ist(end_dt)), None)
            if not match:
                alts = suggest_alternatives(db, requested_start=start_dt, vehicle_type=vehicle_type, duration_min=actual_slot_minutes, kind=kind, preferred_gender=preferred_gender, learner_id=learner["id"])
                raise AppError(409, "NO_AVAILABLE_SLOT", "No instructor/vehicle combination is available at the requested time", details={"alternatives": alts})
            instructor_id = match["instructorId"]
            instructor = db.get(Instructor, instructor_id)
            if not payload.get("vehicleId") and match.get("vehicleId"):
                payload["vehicleId"] = match["vehicleId"]

        # Validate vehicle (if required)
        vehicle_id = payload.get("vehicleId")
        if kind in VEHICLE_REQUIRED_KINDS:
            if not vehicle_id:
                raise AppError(422, "VEHICLE_REQUIRED", f"A {vehicle_type} must be assigned for '{kind}' lessons")
            veh = fleet.get_vehicle(vehicle_id)
            if veh["vehicleType"] != vehicle_type:
                raise AppError(422, "VEHICLE_TYPE_MISMATCH", f"Vehicle '{vehicle_id}' is a {veh['vehicleType']}, expected {vehicle_type}")
            if vehicle_type == "car" and not veh.get("dualControl", True):
                raise AppError(422, "DUAL_CONTROL_REQUIRED", "Learner car lessons require a dual-control car")
            if veh["status"] != "available":
                alts = suggest_alternatives(db, requested_start=start_dt, vehicle_type=vehicle_type, duration_min=actual_slot_minutes, kind=kind, preferred_gender=preferred_gender, learner_id=learner["id"])
                raise AppError(409, "VEHICLE_UNAVAILABLE", f"Vehicle '{vehicle_id}' is currently {veh['status']}", details={"alternatives": alts})
        else:
            vehicle_id = None

        # Atomic overlap check using half-open [start, end)
        conflicts = check_resource_conflicts(
            db,
            start_dt=start_dt,
            end_dt=end_dt,
            instructor_id=instructor_id,
            vehicle_id=vehicle_id,
            learner_id=learner["id"],
            kind=kind,
        )
        if conflicts:
            alts = suggest_alternatives(
                db,
                requested_start=start_dt,
                vehicle_type=vehicle_type,
                duration_min=actual_slot_minutes,
                kind=kind,
                preferred_gender=preferred_gender,
                learner_id=learner["id"],
            )
            raise AppError(
                409,
                "BOOKING_CONFLICT",
                "Requested time slot conflicts with an existing reservation: " + "; ".join(conflicts),
                details={"conflicts": conflicts, "alternatives": alts},
            )

        lesson_id = _new_id("B")
        lesson = Lesson(
            id=lesson_id,
            learner_id=learner["id"],
            enrollment_id=enrollment["id"] if enrollment else None,
            instructor_id=instructor_id,
            vehicle_id=vehicle_id,
            vehicle_type=vehicle_type,
            kind=kind,
            status="booked",
            scheduled_start=to_utc_naive(start_dt),
            scheduled_end=to_utc_naive(end_dt),
            attendance="pending",
            pickup_required=bool(payload.get("pickupRequired") or payload.get("pickup")),
            pickup_address=payload.get("pickup") or (learner.get("pickup") if payload.get("pickupRequired") else None),
            charge_paise=charge_paise,
            credit_consumed=False,
            notes=payload.get("notes"),
            idempotency_key=idempotency_key,
            reminder_dedupe_key=f"reminder:{lesson_id}",
        )
        db.add(lesson)
        db.flush()

        _record_history(
            db,
            lesson_id=lesson.id,
            event_type="created",
            actor_user_id=user.userId,
            reason=f"Booked {kind} lesson",
            new_ins=instructor_id,
            new_veh=vehicle_id,
            new_start=lesson.scheduled_start,
            new_end=lesson.scheduled_end,
        )

        # Reminder notification for day before
        _queue_reminder(
            lesson,
            f"Reminder: Your {kind} lesson ({lesson.id}) is scheduled for {to_iso_ist(start_dt)}.",
        )

        result = serialize_lesson(db, lesson)
        _save_idempotency(db, idempotency_key, "POST /operations/bookings", result, 201)
        db.commit()
        return result


def cancel_lesson(
    db: Session,
    lesson_id: str,
    *,
    user: CurrentUser,
    reason: str | None = None,
    source: str = "learner",
    now_override: datetime | None = None,
) -> dict[str, Any]:
    settings = get_settings()
    with _booking_lock:
        lesson = db.get(Lesson, lesson_id)
        if not lesson:
            raise AppError(404, "LESSON_NOT_FOUND", f"Lesson '{lesson_id}' not found")
        if user.role == "learner" and user.learnerId != lesson.learner_id:
            raise AppError(403, "FORBIDDEN", "You can only cancel your own lessons")
        if user.role == "parent":
            raise AppError(403, "FORBIDDEN", "Parents cannot cancel lessons")
        if lesson.status != "booked":
            raise AppError(409, "INVALID_STATUS", f"Cannot cancel a lesson with status '{lesson.status}'")

        effective_now = ensure_ist(now_override) if now_override else now_ist()
        scheduled_ist = _req_ist(lesson.scheduled_start)
        minutes_before = (scheduled_ist - effective_now).total_seconds() / 60.0

        # Policy: strictly < 180 minutes by learner consumes 1 credit on included road lessons.
        # Exactly 180 minutes or more, OR school-caused disruption, NEVER consumes credit.
        if source == "school":
            lesson.status = "cancelled"
            lesson.credit_consumed = False
        elif lesson.kind == "road" and minutes_before < settings.late_cancel_threshold_minutes:
            lesson.status = "late_cancelled"
            lesson.credit_consumed = True
        else:
            lesson.status = "cancelled"
            lesson.credit_consumed = False

        lesson.cancel_reason = reason or ("School disruption" if source == "school" else "Learner cancelled")
        lesson.cancelled_by = user.userId
        lesson.cancelled_at = to_utc_naive(effective_now)

        if lesson.reminder_dedupe_key:
            NotificationAdapter().cancel_alert(lesson.reminder_dedupe_key)

        _record_history(
            db,
            lesson_id=lesson.id,
            event_type="cancelled",
            actor_user_id=user.userId,
            reason=f"{lesson.status} ({source}): {lesson.cancel_reason}",
            prev_ins=lesson.instructor_id,
            prev_veh=lesson.vehicle_id,
            prev_start=lesson.scheduled_start,
            prev_end=lesson.scheduled_end,
        )
        db.commit()
        return serialize_lesson(db, lesson)


def reschedule_lesson(
    db: Session,
    lesson_id: str,
    payload: dict[str, Any],
    *,
    user: CurrentUser,
    now_override: datetime | None = None,
) -> dict[str, Any]:
    settings = get_settings()
    fleet = FleetAdapter()
    with _booking_lock:
        lesson = db.get(Lesson, lesson_id)
        if not lesson:
            raise AppError(404, "LESSON_NOT_FOUND", f"Lesson '{lesson_id}' not found")
        if user.role == "learner" and user.learnerId != lesson.learner_id:
            raise AppError(403, "FORBIDDEN", "You can only reschedule your own lessons")
        if user.role == "parent":
            raise AppError(403, "FORBIDDEN", "Parents cannot reschedule lessons")
        if lesson.status not in ("booked", "needs_rebooking"):
            raise AppError(409, "INVALID_STATUS", f"Cannot reschedule a lesson with status '{lesson.status}'")

        new_start = parse_iso_ist(payload["start"])
        new_end = parse_iso_ist(payload["end"])
        validate_operating_hours(new_start, new_end)

        new_ins_id = payload.get("instructorId") or lesson.instructor_id
        new_veh_id = payload.get("vehicleId") if "vehicleId" in payload and payload.get("vehicleId") else lesson.vehicle_id

        # Check late change policy for learner-initiated reschedules
        effective_now = ensure_ist(now_override) if now_override else now_ist()
        old_start_ist = _req_ist(lesson.scheduled_start)
        mins_before = (old_start_ist - effective_now).total_seconds() / 60.0
        if (
            user.role == "learner"
            and lesson.status == "booked"
            and mins_before < settings.late_cancel_threshold_minutes
            and not payload.get("confirmLatePolicy")
        ):
            raise AppError(
                422,
                "LATE_POLICY_CONFIRMATION_REQUIRED",
                f"Rescheduling less than {settings.late_cancel_threshold_minutes} minutes before start requires confirming the late-change policy.",
            )

        # Validate instructor
        ins = db.get(Instructor, new_ins_id) if new_ins_id else None
        if not ins or ins.status != "active":
            raise AppError(409, "INSTRUCTOR_UNAVAILABLE", f"Instructor '{new_ins_id}' is unavailable")
        if not instructor_has_shift(db, ins.id, new_start, new_end) or instructor_on_leave(db, ins.id, new_start, new_end):
            alts = suggest_alternatives(
                db,
                requested_start=new_start,
                vehicle_type=lesson.vehicle_type,
                duration_min=int((new_end - new_start).total_seconds() // 60),
                kind=lesson.kind,
                learner_id=lesson.learner_id,
            )
            raise AppError(409, "INSTRUCTOR_UNAVAILABLE", f"Instructor '{new_ins_id}' is not available for the new slot", details={"alternatives": alts})

        # Validate vehicle if required
        if lesson.kind in VEHICLE_REQUIRED_KINDS:
            if not new_veh_id:
                raise AppError(422, "VEHICLE_REQUIRED", "A vehicle is required for this lesson")
            veh = fleet.get_vehicle(new_veh_id)
            if veh["status"] != "available":
                alts = suggest_alternatives(
                    db,
                    requested_start=new_start,
                    vehicle_type=lesson.vehicle_type,
                    duration_min=int((new_end - new_start).total_seconds() // 60),
                    kind=lesson.kind,
                    learner_id=lesson.learner_id,
                )
                raise AppError(409, "VEHICLE_UNAVAILABLE", f"Vehicle '{new_veh_id}' is {veh['status']}", details={"alternatives": alts})

        # Conflict check excluding self (preserves old booking if this fails!)
        conflicts = check_resource_conflicts(
            db,
            start_dt=new_start,
            end_dt=new_end,
            instructor_id=new_ins_id,
            vehicle_id=new_veh_id if lesson.kind in VEHICLE_REQUIRED_KINDS else None,
            learner_id=lesson.learner_id,
            exclude_lesson_id=lesson.id,
        )
        if conflicts:
            alts = suggest_alternatives(
                db,
                requested_start=new_start,
                vehicle_type=lesson.vehicle_type,
                duration_min=int((new_end - new_start).total_seconds() // 60),
                kind=lesson.kind,
                learner_id=lesson.learner_id,
            )
            raise AppError(409, "BOOKING_CONFLICT", "New slot conflicts with existing booking: " + "; ".join(conflicts), details={"conflicts": conflicts, "alternatives": alts})

        prev_ins, prev_veh, prev_start, prev_end = lesson.instructor_id, lesson.vehicle_id, lesson.scheduled_start, lesson.scheduled_end
        lesson.instructor_id = new_ins_id
        lesson.vehicle_id = new_veh_id if lesson.kind in VEHICLE_REQUIRED_KINDS else None
        lesson.scheduled_start = to_utc_naive(new_start)
        lesson.scheduled_end = to_utc_naive(new_end)
        lesson.status = "booked"

        # Replace obsolete reminder
        notifier = NotificationAdapter()
        if lesson.reminder_dedupe_key:
            notifier.cancel_alert(lesson.reminder_dedupe_key)
        lesson.reminder_dedupe_key = f"reminder:{lesson.id}:{uuid.uuid4().hex[:6]}"
        _queue_reminder(lesson, f"Updated Reminder: Lesson {lesson.id} moved to {to_iso_ist(new_start)}.")

        _record_history(
            db,
            lesson_id=lesson.id,
            event_type="rescheduled",
            actor_user_id=user.userId,
            reason=payload.get("reason") or "Rescheduled",
            prev_ins=prev_ins,
            new_ins=lesson.instructor_id,
            prev_veh=prev_veh,
            new_veh=lesson.vehicle_id,
            prev_start=prev_start,
            prev_end=prev_end,
            new_start=lesson.scheduled_start,
            new_end=lesson.scheduled_end,
        )
        db.commit()
        return serialize_lesson(db, lesson)


def complete_lesson(
    db: Session,
    lesson_id: str,
    payload: dict[str, Any],
    *,
    user: CurrentUser,
) -> dict[str, Any]:
    with _booking_lock:
        lesson = db.get(Lesson, lesson_id)
        if not lesson:
            raise AppError(404, "LESSON_NOT_FOUND", f"Lesson '{lesson_id}' not found")

        # Authorization: assigned instructor, staff, or admin only
        if user.role == "instructor" and user.instructorId != lesson.instructor_id:
            raise AppError(403, "FORBIDDEN", "Only the assigned instructor or staff can complete this lesson")
        if user.role not in ("admin", "staff", "instructor"):
            raise AppError(403, "FORBIDDEN", f"Role '{user.role}' cannot complete lessons")

        # Idempotent: repeated calls return the same completion without double-counting credits or billing
        if lesson.status == "completed":
            return serialize_lesson(db, lesson)
        if lesson.status not in ("booked",):
            raise AppError(409, "INVALID_STATUS", f"Cannot complete a lesson in status '{lesson.status}'")

        actual_start = parse_iso_ist(payload["actualStart"]) if payload.get("actualStart") else _req_ist(lesson.scheduled_start)
        actual_end = parse_iso_ist(payload["actualEnd"]) if payload.get("actualEnd") else actual_start + timedelta(minutes=int(payload["actualMinutes"]))

        lesson.status = "completed"
        lesson.actual_minutes = int(payload["actualMinutes"])
        lesson.driver_id = payload["driverId"]
        lesson.attendance = payload.get("attendance", "present")
        lesson.actual_start = to_utc_naive(actual_start)
        lesson.actual_end = to_utc_naive(actual_end)
        lesson.completed_by = user.userId
        lesson.completed_at = to_utc_naive(now_ist())
        if payload.get("notes"):
            lesson.notes = payload["notes"]

        # Only included road lessons consume package credits!
        lesson.credit_consumed = lesson.kind == "road"

        # Send completed extra / refresher lessons once to Atharv's billing module
        if lesson.kind in ("extra", "refresher") and lesson.charge_paise > 0 and not lesson.billed_synced:
            office = OfficeAdapter()
            sync_resp = office.send_billable_lesson_charge({
                "lessonId": lesson.id,
                "learnerId": lesson.learner_id,
                "enrollmentId": lesson.enrollment_id,
                "kind": lesson.kind,
                "chargePaise": lesson.charge_paise,
                "completedAt": _iso_from_utc(lesson.completed_at),
            })
            lesson.billed_synced = True
            lesson.billing_sync_ref = sync_resp.get("billingSyncRef")

        _record_history(
            db,
            lesson_id=lesson.id,
            event_type="completed",
            actor_user_id=user.userId,
            reason=f"Completed ({lesson.actual_minutes} min, driver={lesson.driver_id})",
            prev_ins=lesson.instructor_id,
            new_ins=lesson.instructor_id,
            prev_veh=lesson.vehicle_id,
            new_veh=lesson.vehicle_id,
            new_start=lesson.actual_start,
            new_end=lesson.actual_end,
        )
        db.commit()
        return serialize_lesson(db, lesson)


def save_lesson_feedback(
    db: Session,
    lesson_id: str,
    payload: dict[str, Any],
    *,
    user: CurrentUser,
) -> dict[str, Any]:
    lesson = db.get(Lesson, lesson_id)
    if not lesson:
        raise AppError(404, "LESSON_NOT_FOUND", f"Lesson '{lesson_id}' not found")
    if user.role != "instructor":
        raise AppError(403, "FORBIDDEN", "Only the assigned instructor can submit or edit lesson feedback.")
    if user.instructorId != lesson.instructor_id:
        raise AppError(403, "FORBIDDEN", "Only the assigned instructor can submit feedback for this lesson.")

    skill_catalog = {s["code"]: s["label"] for s in get_skills_for_vehicle_type(lesson.vehicle_type)}

    fb = db.query(LessonFeedback).filter(LessonFeedback.lesson_id == lesson.id).first()
    if fb:
        fb.topics_covered = payload.get("topicsCovered", [])
        fb.strengths = payload.get("strengths")
        fb.weaknesses = payload.get("weaknesses")
        fb.mistakes = payload.get("mistakes")
        fb.feedback_text = payload.get("feedbackText")
        fb.recommended_next_practice = payload.get("recommendedNextPractice")
        db.query(SkillRating).filter(SkillRating.feedback_id == fb.id).delete()
    else:
        fb = LessonFeedback(
            id=_new_id("FB"),
            lesson_id=lesson.id,
            learner_id=lesson.learner_id,
            instructor_id=lesson.instructor_id or (user.instructorId or "I01"),
            topics_covered=payload.get("topicsCovered", []),
            strengths=payload.get("strengths"),
            weaknesses=payload.get("weaknesses"),
            mistakes=payload.get("mistakes"),
            feedback_text=payload.get("feedbackText"),
            recommended_next_practice=payload.get("recommendedNextPractice"),
        )
        db.add(fb)
        db.flush()

    ratings_out = []
    for item in payload.get("skillRatings", []):
        code = item["skillCode"]
        label = item.get("skillLabel") or skill_catalog.get(code, code.replace("_", " ").title())
        sr = SkillRating(
            id=_new_id("SR"),
            feedback_id=fb.id,
            lesson_id=lesson.id,
            learner_id=lesson.learner_id,
            skill_code=code,
            skill_label=label,
            vehicle_type=lesson.vehicle_type,
            rating=int(item["rating"]),
            practised=bool(item.get("practised", True)),
            notes=item.get("notes"),
        )
        db.add(sr)
        ratings_out.append({
            "skillCode": code,
            "skillLabel": label,
            "rating": sr.rating,
            "practised": sr.practised,
            "notes": sr.notes,
        })

    db.commit()
    return {
        "id": fb.id,
        "lessonId": fb.lesson_id,
        "learnerId": fb.learner_id,
        "instructorId": fb.instructor_id,
        "topicsCovered": fb.topics_covered,
        "strengths": fb.strengths,
        "weaknesses": fb.weaknesses,
        "mistakes": fb.mistakes,
        "feedbackText": fb.feedback_text,
        "recommendedNextPractice": fb.recommended_next_practice,
        "skillRatings": ratings_out,
    }


def get_learner_progress(db: Session, learner_id: str, user: CurrentUser) -> dict[str, Any]:
    office = OfficeAdapter()
    if user.role == "learner" and user.learnerId != learner_id:
        raise AppError(403, "FORBIDDEN", "Learners can only view their own progress")
    if user.role == "parent" and not office.is_parent_linked(user.userId, learner_id):
        raise AppError(403, "FORBIDDEN", "Parent account is not verified/linked to this learner")

    settings = get_settings()
    learner = office.get_learner(learner_id)
    usage = get_usage_summary(db, learner_id)
    lessons = (
        db.query(Lesson)
        .filter(Lesson.learner_id == learner_id)
        .order_by(Lesson.scheduled_start.asc())
        .all()
    )
    feedbacks = (
        db.query(LessonFeedback)
        .filter(LessonFeedback.learner_id == learner_id)
        .order_by(LessonFeedback.created_at.asc())
        .all()
    )

    vehicle_type = usage.get("vehicleType") or (lessons[0].vehicle_type if lessons else "car")
    skill_catalog = get_skills_for_vehicle_type(vehicle_type)

    latest_by_skill: dict[str, dict[str, Any]] = {}
    trend_points: list[dict[str, Any]] = []
    feedback_history: list[dict[str, Any]] = []

    for fb in feedbacks:
        ins = db.get(Instructor, fb.instructor_id)
        lesson = next((l for l in lessons if l.id == fb.lesson_id), None)
        point: dict[str, Any] = {
            "lessonId": fb.lesson_id,
            "date": (_iso_from_utc(lesson.scheduled_start) or "")[:10] if lesson else fb.created_at.date().isoformat(),
        }
        ratings_list = []
        for sr in fb.ratings:
            latest_by_skill[sr.skill_code] = {
                "skillCode": sr.skill_code,
                "skillLabel": sr.skill_label,
                "rating": sr.rating,
                "lessonId": fb.lesson_id,
                "notes": sr.notes,
            }
            point[sr.skill_code] = sr.rating
            ratings_list.append({
                "skillCode": sr.skill_code,
                "skillLabel": sr.skill_label,
                "rating": sr.rating,
                "practised": sr.practised,
                "notes": sr.notes,
            })
        if ratings_list:
            point["average"] = round(sum(r["rating"] for r in ratings_list) / len(ratings_list), 2)
        trend_points.append(point)
        feedback_history.append({
            "id": fb.id,
            "lessonId": fb.lesson_id,
            "date": point["date"],
            "instructorId": fb.instructor_id,
            "instructorName": ins.name if ins else fb.instructor_id,
            "topicsCovered": fb.topics_covered,
            "strengths": fb.strengths,
            "weaknesses": fb.weaknesses,
            "mistakes": fb.mistakes,
            "feedbackText": fb.feedback_text,
            "recommendedNextPractice": fb.recommended_next_practice,
            "skillRatings": ratings_list,
        })

    # Order skills cleanly and compute weak/strong areas
    latest_skills = []
    for s in skill_catalog:
        entry = latest_by_skill.get(s["code"])
        latest_skills.append({
            "skillCode": s["code"],
            "skillLabel": s["label"],
            "rating": entry["rating"] if entry else 0,
            "lessonId": entry["lessonId"] if entry else None,
        })
    rated_skills = [s for s in latest_skills if s["rating"] > 0]
    avg_rating = round(sum(s["rating"] for s in rated_skills) / len(rated_skills), 2) if rated_skills else 0.0
    weak_areas = [s for s in rated_skills if s["rating"] <= 2]
    strong_areas = [s for s in rated_skills if s["rating"] >= 4]
    school_ready = bool(rated_skills) and avg_rating >= settings.practical_readiness_min_avg_rating and len(weak_areas) == 0

    completed_count = sum(1 for l in lessons if l.status == "completed")
    absent_count = sum(1 for l in lessons if l.attendance == "absent")
    attendance_rate = round((completed_count / max(1, completed_count + absent_count)) * 100, 1) if (completed_count + absent_count) > 0 else 100.0

    # Handover snapshot for replacement instructors
    latest_fb = feedback_history[-1] if feedback_history else None

    return {
        "learner": learner,
        "vehicleType": vehicle_type,
        "usage": usage,
        "attendanceRate": attendance_rate,
        "averageRating": avg_rating,
        "readiness": {
            "ready": school_ready,
            "label": "Ready for Mock RTO Assessment" if school_ready else "Needs More Practice",
            "disclaimer": "School assessment only — NOT official RTO certification.",
            "threshold": settings.practical_readiness_min_avg_rating,
        },
        "skills": latest_skills,
        "weakAreas": weak_areas,
        "strongAreas": strong_areas,
        "trend": trend_points,
        "feedbackHistory": list(reversed(feedback_history)),
        "handoverSummary": {
            "lastInstructor": latest_fb["instructorName"] if latest_fb else None,
            "recommendedNextPractice": latest_fb["recommendedNextPractice"] if latest_fb else None,
            "weakAreaLabels": [w["skillLabel"] for w in weak_areas],
            "lastFeedbackText": latest_fb["feedbackText"] if latest_fb else None,
        },
        "lessons": [serialize_lesson(db, l) for l in reversed(lessons)],
    }


def handle_disruption(
    db: Session,
    payload: dict[str, Any],
    *,
    user: CurrentUser,
) -> dict[str, Any]:
    """Idempotent automatic reassignment for vehicle breakdowns or sick instructors.

    Does NOT modify fleet vehicle status (Shantanu owns fleet).
    Does NOT consume learner credits on school-caused disruptions.
    Respects RTO practised-vehicle requirement by flagging conflicts for staff approval.
    """
    fleet = FleetAdapter()
    notifier = NotificationAdapter()

    disruption_type = payload["disruptionType"]
    target_id = payload["targetId"]
    start_dt = parse_iso_ist(payload["start"])
    end_dt = parse_iso_ist(payload["end"])
    reason = payload.get("reason") or f"{disruption_type} reported for {target_id}"
    idem_key = payload.get("idempotencyKey") or f"{disruption_type}:{target_id}:{to_iso_ist(start_dt)}:{to_iso_ist(end_dt)}"

    with _booking_lock:
        existing = db.query(DisruptionEvent).filter(DisruptionEvent.idempotency_key == idem_key).first()
        if existing:
            return {
                "eventId": existing.id,
                "idempotentReplay": True,
                "disruptionType": existing.disruption_type,
                "targetId": existing.target_id,
                **existing.summary_json,
            }

        s_utc = to_utc_naive(start_dt)
        e_utc = to_utc_naive(end_dt)

        q = db.query(Lesson).filter(
            Lesson.status == "booked",
            Lesson.scheduled_start < e_utc,
            Lesson.scheduled_end > s_utc,
        )
        if disruption_type == "vehicle_breakdown":
            q = q.filter(Lesson.vehicle_id == target_id)
        else:
            q = q.filter(Lesson.instructor_id == target_id)
        affected = q.order_by(Lesson.scheduled_start.asc()).all()

        event_id = _new_id("DISR")
        reassigned: list[dict[str, Any]] = []
        queued: list[dict[str, Any]] = []
        rto_conflicts: list[dict[str, Any]] = []

        # Notify responsible staff once about the disruption
        notifier.send_alert(
            dedupe_key=f"disruption-staff:{event_id}",
            text=f"Disruption: {disruption_type} on {target_id} ({len(affected)} lesson(s) affected). Reason: {reason}",
            due_at=to_iso_ist(now_ist()),
            recipient_user_id="U-STAFF",
        )

        available_vehicles = fleet.list_vehicles(only_available=True) if disruption_type == "vehicle_breakdown" else []
        all_active_instructors = db.query(Instructor).filter(Instructor.status == "active").all() if disruption_type == "instructor_sick" else []

        for lesson in affected:
            l_start = _req_ist(lesson.scheduled_start)
            l_end = _req_ist(lesson.scheduled_end)
            prev_ins, prev_veh = lesson.instructor_id, lesson.vehicle_id
            lesson.disrupted_by_event_id = event_id

            # RTO practised-vehicle conflict rule: never silently replace the requested car!
            if disruption_type == "vehicle_breakdown" and lesson.kind == "rto":
                lesson.status = "needs_rebooking"
                lesson.credit_consumed = False
                _record_history(
                    db,
                    lesson_id=lesson.id,
                    event_type="disruption_queued",
                    actor_user_id=user.userId,
                    reason=f"RTO practised-vehicle conflict ({target_id}): staff approval required",
                    prev_ins=prev_ins,
                    new_ins=lesson.instructor_id,
                    prev_veh=prev_veh,
                    new_veh=None,
                    prev_start=lesson.scheduled_start,
                    prev_end=lesson.scheduled_end,
                )
                rto_conflicts.append({"lessonId": lesson.id, "learnerId": lesson.learner_id, "requestedVehicleId": target_id})
                notifier.send_alert(
                    dedupe_key=f"disruption-rto:{event_id}:{lesson.id}",
                    text=f"Action needed: RTO test car {target_id} for lesson {lesson.id} is unavailable. Staff will confirm your replacement.",
                    due_at=to_iso_ist(now_ist()),
                    learner_id=lesson.learner_id,
                )
                continue

            replacement_found = False
            if disruption_type == "vehicle_breakdown":
                candidates = [
                    v for v in available_vehicles
                    if v["id"] != target_id
                    and v["vehicleType"] == lesson.vehicle_type
                    and (lesson.vehicle_type != "car" or v.get("dualControl", True))
                ]
                for cand in candidates:
                    conflicts = check_resource_conflicts(
                        db,
                        start_dt=l_start,
                        end_dt=l_end,
                        instructor_id=None,
                        vehicle_id=cand["id"],
                        learner_id=None,
                        exclude_lesson_id=lesson.id,
                    )
                    if not conflicts:
                        lesson.vehicle_id = cand["id"]
                        _record_history(
                            db,
                            lesson_id=lesson.id,
                            event_type="reassigned_vehicle",
                            actor_user_id=user.userId,
                            reason=f"Auto-reassigned due to {reason}",
                            prev_ins=prev_ins,
                            new_ins=lesson.instructor_id,
                            prev_veh=prev_veh,
                            new_veh=cand["id"],
                            prev_start=lesson.scheduled_start,
                            prev_end=lesson.scheduled_end,
                            new_start=lesson.scheduled_start,
                            new_end=lesson.scheduled_end,
                        )
                        notifier.send_alert(
                            dedupe_key=f"disruption-move:{event_id}:{lesson.id}",
                            text=f"Vehicle update: Lesson {lesson.id} moved from {prev_veh} to {cand['id']}. No credit lost.",
                            due_at=to_iso_ist(now_ist()),
                            learner_id=lesson.learner_id,
                        )
                        reassigned.append({"lessonId": lesson.id, "learnerId": lesson.learner_id, "fromVehicleId": prev_veh, "toVehicleId": cand["id"]})
                        replacement_found = True
                        break
            else:
                # Instructor sick: respect qualification, shift, leave, learner gender preference, and overlaps
                try:
                    learner = OfficeAdapter().get_learner(lesson.learner_id)
                    pref_gender = (learner.get("preference") or {}).get("preferredGender")
                except AppError:
                    pref_gender = None
                candidates = [
                    ins for ins in all_active_instructors
                    if ins.id != target_id and lesson.vehicle_type in (ins.vehicle_types or [])
                ]
                # Sort preferring matching gender first
                if pref_gender:
                    candidates = [c for c in candidates if c.gender == pref_gender]
                for cand in candidates:
                    if not instructor_has_shift(db, cand.id, l_start, l_end):
                        continue
                    if instructor_on_leave(db, cand.id, l_start, l_end):
                        continue
                    conflicts = check_resource_conflicts(
                        db,
                        start_dt=l_start,
                        end_dt=l_end,
                        instructor_id=cand.id,
                        vehicle_id=None,
                        learner_id=None,
                        exclude_lesson_id=lesson.id,
                    )
                    if not conflicts:
                        lesson.instructor_id = cand.id
                        _record_history(
                            db,
                            lesson_id=lesson.id,
                            event_type="reassigned_instructor",
                            actor_user_id=user.userId,
                            reason=f"Auto-reassigned due to {reason}",
                            prev_ins=prev_ins,
                            new_ins=cand.id,
                            prev_veh=prev_veh,
                            new_veh=lesson.vehicle_id,
                            prev_start=lesson.scheduled_start,
                            prev_end=lesson.scheduled_end,
                            new_start=lesson.scheduled_start,
                            new_end=lesson.scheduled_end,
                        )
                        notifier.send_alert(
                            dedupe_key=f"disruption-move:{event_id}:{lesson.id}",
                            text=f"Instructor update: Lesson {lesson.id} reassigned from {prev_ins} to {cand.name} ({cand.id}). No credit lost.",
                            due_at=to_iso_ist(now_ist()),
                            learner_id=lesson.learner_id,
                        )
                        reassigned.append({"lessonId": lesson.id, "learnerId": lesson.learner_id, "fromInstructorId": prev_ins, "toInstructorId": cand.id})
                        replacement_found = True
                        break

            if not replacement_found:
                lesson.status = "needs_rebooking"
                lesson.credit_consumed = False
                _record_history(
                    db,
                    lesson_id=lesson.id,
                    event_type="disruption_queued",
                    actor_user_id=user.userId,
                    reason=f"No free replacement available during {reason}",
                    prev_ins=prev_ins,
                    new_ins=lesson.instructor_id,
                    prev_veh=prev_veh,
                    new_veh=lesson.vehicle_id,
                    prev_start=lesson.scheduled_start,
                    prev_end=lesson.scheduled_end,
                )
                notifier.send_alert(
                    dedupe_key=f"disruption-queue:{event_id}:{lesson.id}",
                    text=f"Lesson {lesson.id} needs rebooking due to {reason}. No credit has been deducted.",
                    due_at=to_iso_ist(now_ist()),
                    learner_id=lesson.learner_id,
                )
                queued.append({"lessonId": lesson.id, "learnerId": lesson.learner_id, "reason": "No compatible replacement available"})

        summary = {
            "affectedCount": len(affected),
            "reassigned": reassigned,
            "needsRebooking": queued,
            "rtoConflicts": rto_conflicts,
            "creditDeducted": False,
        }
        event = DisruptionEvent(
            id=event_id,
            idempotency_key=idem_key,
            disruption_type=disruption_type,
            target_id=target_id,
            start_dt=s_utc,
            end_dt=e_utc,
            reason=reason,
            summary_json=summary,
        )
        db.add(event)
        db.commit()
        return {
            "eventId": event.id,
            "idempotentReplay": False,
            "disruptionType": disruption_type,
            "targetId": target_id,
            **summary,
        }


def lookup_driver(
    db: Session,
    *,
    timestamp_iso: str,
    vehicle_id: str | None = None,
    reg_no: str | None = None,
) -> dict[str, Any]:
    """Vehicle + timestamp lookup for Shantanu's traffic fine module."""
    fleet = FleetAdapter()
    resolved_vehicle_id = vehicle_id
    if not resolved_vehicle_id and reg_no:
        vehicles = fleet.list_vehicles()
        found = next((v for v in vehicles if v.get("regNo", "").lower() == reg_no.lower()), None)
        if not found:
            return {"status": "unresolved", "message": f"No vehicle found with registration '{reg_no}'", "matches": []}
        resolved_vehicle_id = found["id"]

    if not resolved_vehicle_id:
        raise AppError(422, "VEHICLE_IDENTIFIER_REQUIRED", "Provide vehicleId or regNo")

    ts_utc = to_utc_naive(parse_iso_ist(timestamp_iso))
    lessons = (
        db.query(Lesson)
        .filter(
            Lesson.vehicle_id == resolved_vehicle_id,
            Lesson.status.in_(("booked", "completed")),
        )
        .all()
    )

    matches = []
    for l in lessons:
        win_start = l.actual_start or l.scheduled_start
        win_end = l.actual_end or l.scheduled_end
        if win_start <= ts_utc < win_end:
            matches.append(l)

    if len(matches) == 0:
        return {
            "status": "unresolved",
            "vehicleId": resolved_vehicle_id,
            "timestamp": timestamp_iso,
            "message": "No active or completed driving record matches this vehicle and timestamp.",
            "matches": [],
        }

    if len(matches) > 1:
        return {
            "status": "ambiguous",
            "vehicleId": resolved_vehicle_id,
            "timestamp": timestamp_iso,
            "message": f"Multiple ({len(matches)}) driving records overlap this timestamp; manual review required.",
            "matches": [serialize_lesson(db, m) for m in matches],
        }

    m = matches[0]
    history = (
        db.query(LessonAssignmentHistory)
        .filter(LessonAssignmentHistory.lesson_id == m.id)
        .order_by(LessonAssignmentHistory.created_at.asc())
        .all()
    )
    return {
        "status": "matched",
        "vehicleId": resolved_vehicle_id,
        "timestamp": timestamp_iso,
        "lessonId": m.id,
        "learnerId": m.learner_id,
        "instructorId": m.instructor_id,
        "driverId": m.driver_id or m.learner_id,
        "lesson": serialize_lesson(db, m),
        "assignmentHistory": [
            {
                "id": h.id,
                "eventType": h.event_type,
                "previousVehicleId": h.previous_vehicle_id,
                "newVehicleId": h.new_vehicle_id,
                "previousInstructorId": h.previous_instructor_id,
                "newInstructorId": h.new_instructor_id,
                "reason": h.reason,
                "createdAt": h.created_at.isoformat(),
            }
            for h in history
        ],
    }
