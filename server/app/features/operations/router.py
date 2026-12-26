"""FastAPI router for FirstGear Operations (/api/v1/operations/*)."""
from __future__ import annotations

from datetime import datetime
from typing import Any
from fastapi import APIRouter, Depends, Header, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.security import CurrentUser, get_current_user, require_roles
from app.core.time_utils import demo_day_date_str, from_utc_naive_to_ist, parse_iso_ist, to_iso_ist, to_utc_naive
from app.features.operations.adapters import FleetAdapter, OfficeAdapter, get_skills_for_vehicle_type, mock_event_logs
from app.features.operations.models import (
    DisruptionEvent,
    Instructor,
    InstructorLeave,
    InstructorShift,
    Lesson,
    LessonAssignmentHistory,
)
from app.features.operations.scheduler import find_available_slots
from app.features.operations.schemas import (
    BookingCreateRequest,
    CancelRequest,
    CompleteLessonRequest,
    DisruptionReassignRequest,
    FeedbackCreateRequest,
    InstructorCreateRequest,
    InstructorUpdateRequest,
    LeaveCreateRequest,
    RescheduleRequest,
    ShiftUpdateRequest,
)
from app.features.operations import service

router = APIRouter(prefix="/operations", tags=["Operations"])


# ---------- Metadata & Peer Read-Through Helpers (for Operations UI) ----------

@router.get("/meta")
def get_operations_meta():
    return {
        "domain": "operations",
        "owner": "Rutraj",
        "demoDate": demo_day_date_str(0),
        "operatingHours": {"start": "06:00", "end": "20:00", "timezone": "Asia/Kolkata"},
        "durationsMin": {"scooter": 30, "car": 45, "refresher": 60},
        "lateCancelThresholdMin": 180,
        "skills": {
            "car": get_skills_for_vehicle_type("car"),
            "scooter": get_skills_for_vehicle_type("scooter"),
        },
    }


@router.get("/learners")
def list_peer_learners(user: CurrentUser = Depends(get_current_user)):
    office = OfficeAdapter()
    if user.role == "learner":
        return [office.get_learner(user.learnerId)] if user.learnerId else []
    if user.role == "parent":
        return office.get_linked_learners_for_parent(user.userId)
    return office.list_learners()


@router.get("/vehicles")
def list_peer_vehicles(
    vehicleType: str | None = Query(default=None),
    onlyAvailable: bool = Query(default=False),
    _user: CurrentUser = Depends(get_current_user),
):
    return FleetAdapter().list_vehicles(vehicle_type=vehicleType, only_available=onlyAvailable)


@router.get("/alerts-log")
def get_mock_alerts_log(user: CurrentUser = Depends(get_current_user)):
    require_roles(user, {"admin", "staff", "instructor"})
    return {
        "alerts": mock_event_logs.alerts,
        "cancelledAlertKeys": mock_event_logs.cancelled_alert_keys,
        "billingCharges": mock_event_logs.billing_charges,
    }


# ---------- Module 1: Instructors, Shifts, Leaves ----------

@router.get("/instructors")
def list_instructors(
    vehicleType: str | None = Query(default=None),
    gender: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(get_current_user),
):
    q = db.query(Instructor)
    if gender:
        q = q.filter(Instructor.gender == gender)
    if status_filter:
        q = q.filter(Instructor.status == status_filter)
    rows = q.order_by(Instructor.id.asc()).all()
    if vehicleType:
        rows = [r for r in rows if vehicleType in (r.vehicle_types or [])]
    return [service.serialize_instructor(db, ins) for ins in rows]


@router.get("/instructors/{instructor_id}")
def get_instructor(
    instructor_id: str,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(get_current_user),
):
    ins = db.get(Instructor, instructor_id)
    if not ins:
        raise AppError(404, "INSTRUCTOR_NOT_FOUND", f"Instructor '{instructor_id}' not found")
    return service.serialize_instructor(db, ins)


@router.post("/instructors", status_code=status.HTTP_201_CREATED)
def create_instructor(
    req: InstructorCreateRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    require_roles(user, {"admin", "staff"})
    iid = req.id or service._new_id("I")
    if db.get(Instructor, iid):
        raise AppError(409, "DUPLICATE_INSTRUCTOR", f"Instructor '{iid}' already exists")
    ins = Instructor(
        id=iid,
        name=req.name,
        phone=req.phone,
        email=req.email,
        gender=req.gender,
        qualifications=req.qualifications,
        experience_years=req.experienceYears,
        vehicle_types=req.vehicleTypes,
        hourly_rate_paise=req.hourlyRatePaise,
        status=req.status,
        bio=req.bio,
    )
    db.add(ins)
    db.commit()
    return service.serialize_instructor(db, ins)


@router.patch("/instructors/{instructor_id}")
def update_instructor(
    instructor_id: str,
    req: InstructorUpdateRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    require_roles(user, {"admin", "staff"})
    ins = db.get(Instructor, instructor_id)
    if not ins:
        raise AppError(404, "INSTRUCTOR_NOT_FOUND", f"Instructor '{instructor_id}' not found")
    mapping = {
        "name": "name",
        "phone": "phone",
        "email": "email",
        "gender": "gender",
        "qualifications": "qualifications",
        "experienceYears": "experience_years",
        "vehicleTypes": "vehicle_types",
        "hourlyRatePaise": "hourly_rate_paise",
        "status": "status",
        "bio": "bio",
    }
    data = req.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(ins, mapping[k], v)
    db.commit()
    return service.serialize_instructor(db, ins)


@router.put("/instructors/{instructor_id}/shifts")
def replace_instructor_shifts(
    instructor_id: str,
    req: ShiftUpdateRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    require_roles(user, {"admin", "staff"})
    ins = db.get(Instructor, instructor_id)
    if not ins:
        raise AppError(404, "INSTRUCTOR_NOT_FOUND", f"Instructor '{instructor_id}' not found")
    db.query(InstructorShift).filter(InstructorShift.instructor_id == instructor_id).delete()
    for idx, sh in enumerate(req.shifts):
        db.add(
            InstructorShift(
                id=sh.get("id") or f"SH-{instructor_id}-{sh['dayOfWeek']}-{sh['shiftType'][0].upper()}-{idx}",
                instructor_id=instructor_id,
                day_of_week=int(sh["dayOfWeek"]),
                shift_type=sh["shiftType"],
                start_time=sh["startTime"],
                end_time=sh["endTime"],
                is_active=bool(sh.get("isActive", True)),
            )
        )
    db.commit()
    db.refresh(ins)
    return service.serialize_instructor(db, ins)


@router.post("/instructors/{instructor_id}/leaves", status_code=status.HTTP_201_CREATED)
def add_instructor_leave(
    instructor_id: str,
    req: LeaveCreateRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    require_roles(user, {"admin", "staff", "instructor"})
    if user.role == "instructor" and user.instructorId != instructor_id:
        raise AppError(403, "FORBIDDEN", "Instructors can only record their own leave")
    ins = db.get(Instructor, instructor_id)
    if not ins:
        raise AppError(404, "INSTRUCTOR_NOT_FOUND", f"Instructor '{instructor_id}' not found")
    start_dt = parse_iso_ist(req.start)
    end_dt = parse_iso_ist(req.end)
    if end_dt <= start_dt:
        raise AppError(422, "INVALID_INTERVAL", "Leave end must be after leave start")
    lv = InstructorLeave(
        id=service._new_id("LV"),
        instructor_id=instructor_id,
        leave_type=req.leaveType,
        start_dt=to_utc_naive(start_dt),
        end_dt=to_utc_naive(end_dt),
        reason=req.reason,
        status="approved",
    )
    db.add(lv)
    db.commit()

    disruption_result = None
    if req.autoReassign:
        disruption_result = service.handle_disruption(
            db,
            {
                "disruptionType": "instructor_sick",
                "targetId": instructor_id,
                "start": req.start,
                "end": req.end,
                "reason": req.reason or f"Instructor {req.leaveType} leave",
                "idempotencyKey": f"leave:{lv.id}",
            },
            user=user,
        )

    return {
        "id": lv.id,
        "instructorId": lv.instructor_id,
        "leaveType": lv.leave_type,
        "start": to_iso_ist(from_utc_naive_to_ist(lv.start_dt)),
        "end": to_iso_ist(from_utc_naive_to_ist(lv.end_dt)),
        "reason": lv.reason,
        "status": lv.status,
        "disruptionResult": disruption_result,
    }


@router.get("/instructors/{instructor_id}/leaves")
def list_instructor_leaves(
    instructor_id: str,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(get_current_user),
):
    leaves = (
        db.query(InstructorLeave)
        .filter(InstructorLeave.instructor_id == instructor_id)
        .order_by(InstructorLeave.start_dt.desc())
        .all()
    )
    return [
        {
            "id": lv.id,
            "instructorId": lv.instructor_id,
            "leaveType": lv.leave_type,
            "start": to_iso_ist(from_utc_naive_to_ist(lv.start_dt)),
            "end": to_iso_ist(from_utc_naive_to_ist(lv.end_dt)),
            "reason": lv.reason,
            "status": lv.status,
        }
        for lv in leaves
    ]


# ---------- Module 2: Smart Scheduling Slots ----------

@router.get("/slots")
def get_available_slots(
    date: str = Query(..., description="Calendar date YYYY-MM-DD in Asia/Kolkata"),
    vehicleType: str = Query(default="car"),
    durationMin: int | None = Query(default=None),
    kind: str = Query(default="road"),
    preferredGender: str | None = Query(default=None),
    vehicleId: str | None = Query(default=None),
    instructorId: str | None = Query(default=None),
    learnerId: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(get_current_user),
):
    return find_available_slots(
        db,
        date_str=date,
        vehicle_type=vehicleType,
        duration_min=durationMin,
        kind=kind,
        preferred_gender=preferredGender,
        vehicle_id=vehicleId,
        instructor_id=instructorId,
        learner_id=learnerId,
    )


# ---------- Module 3, 4, 5, 6: Bookings, Lessons, Cancel, Reschedule, Complete ----------

@router.post("/bookings", status_code=status.HTTP_201_CREATED)
def create_booking(
    req: BookingCreateRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    return service.create_booking(db, req.model_dump(), user=user, idempotency_key=idempotency_key)


@router.get("/lessons")
def list_lessons(
    learnerId: str | None = Query(default=None),
    enrollmentId: str | None = Query(default=None),
    instructorId: str | None = Query(default=None),
    vehicleId: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    kind: str | None = Query(default=None),
    from_dt: str | None = Query(default=None, alias="from"),
    to_dt: str | None = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    # Role-based isolation
    if user.role == "learner":
        if learnerId and learnerId != user.learnerId:
            raise AppError(403, "FORBIDDEN", "Learners can only view their own lessons")
        learnerId = user.learnerId
    elif user.role == "parent":
        if not learnerId or not OfficeAdapter().is_parent_linked(user.userId, learnerId):
            raise AppError(403, "FORBIDDEN", "Parent can only view lessons for a linked learner")

    q = db.query(Lesson)
    if learnerId:
        q = q.filter(Lesson.learner_id == learnerId)
    if enrollmentId:
        q = q.filter(Lesson.enrollment_id == enrollmentId)
    if instructorId:
        q = q.filter(Lesson.instructor_id == instructorId)
    if vehicleId:
        q = q.filter(Lesson.vehicle_id == vehicleId)
    if status_filter:
        q = q.filter(Lesson.status == status_filter)
    if kind:
        q = q.filter(Lesson.kind == kind)
    if from_dt:
        parsed_from = parse_iso_ist(from_dt if "T" in from_dt else f"{from_dt}T00:00:00+05:30")
        q = q.filter(Lesson.scheduled_end > to_utc_naive(parsed_from))
    if to_dt:
        parsed_to = parse_iso_ist(to_dt if "T" in to_dt else f"{to_dt}T23:59:59+05:30")
        q = q.filter(Lesson.scheduled_start < to_utc_naive(parsed_to))

    lessons = q.order_by(Lesson.scheduled_start.asc()).all()

    # Pre-fetch peer maps once to avoid N+1 requests
    learner_map = {l["id"]: l for l in OfficeAdapter().list_learners()}
    vehicle_map = {v["id"]: v for v in FleetAdapter().list_vehicles()}
    instructor_map = {i.id: i for i in db.query(Instructor).all()}
    return [
        service.serialize_lesson(db, l, learner_map=learner_map, vehicle_map=vehicle_map, instructor_map=instructor_map)
        for l in lessons
    ]


@router.get("/lessons/{lesson_id}")
def get_lesson(
    lesson_id: str,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    lesson = db.get(Lesson, lesson_id)
    if not lesson:
        raise AppError(404, "LESSON_NOT_FOUND", f"Lesson '{lesson_id}' not found")
    if user.role == "learner" and user.learnerId != lesson.learner_id:
        raise AppError(403, "FORBIDDEN", "Learners can only view their own lessons")
    if user.role == "parent" and not OfficeAdapter().is_parent_linked(user.userId, lesson.learner_id):
        raise AppError(403, "FORBIDDEN", "Parent is not linked to this learner")
    history = (
        db.query(LessonAssignmentHistory)
        .filter(LessonAssignmentHistory.lesson_id == lesson.id)
        .order_by(LessonAssignmentHistory.created_at.asc())
        .all()
    )
    out = service.serialize_lesson(db, lesson)
    out["assignmentHistory"] = [
        {
            "id": h.id,
            "eventType": h.event_type,
            "previousInstructorId": h.previous_instructor_id,
            "newInstructorId": h.new_instructor_id,
            "previousVehicleId": h.previous_vehicle_id,
            "newVehicleId": h.new_vehicle_id,
            "reason": h.reason,
            "actorUserId": h.actor_user_id,
            "createdAt": h.created_at.isoformat(),
        }
        for h in history
    ]
    return out


@router.patch("/lessons/{lesson_id}/reschedule")
def reschedule_lesson(
    lesson_id: str,
    req: RescheduleRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    return service.reschedule_lesson(db, lesson_id, req.model_dump(exclude_unset=True), user=user)


@router.post("/lessons/{lesson_id}/cancel")
def cancel_lesson(
    lesson_id: str,
    req: CancelRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    return service.cancel_lesson(db, lesson_id, user=user, reason=req.reason, source=req.source)


@router.post("/lessons/{lesson_id}/complete")
def complete_lesson(
    lesson_id: str,
    req: CompleteLessonRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    return service.complete_lesson(db, lesson_id, req.model_dump(), user=user)


@router.get("/usage")
def get_usage(
    learnerId: str = Query(...),
    enrollmentId: str | None = Query(default=None),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    if user.role == "learner" and user.learnerId != learnerId:
        raise AppError(403, "FORBIDDEN", "Learners can only view their own lesson usage")
    if user.role == "parent" and not OfficeAdapter().is_parent_linked(user.userId, learnerId):
        raise AppError(403, "FORBIDDEN", "Parent is not linked to this learner")
    return service.get_usage_summary(db, learnerId, enrollmentId)


# ---------- Module 7 & 8: Practical Progress & Parent Portal ----------

@router.post("/lessons/{lesson_id}/feedback", status_code=status.HTTP_201_CREATED)
def submit_feedback(
    lesson_id: str,
    req: FeedbackCreateRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    return service.save_lesson_feedback(db, lesson_id, req.model_dump(), user=user)


@router.get("/progress/{learner_id}")
def get_progress(
    learner_id: str,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    return service.get_learner_progress(db, learner_id, user=user)


# ---------- Module 9: Intelligent Disruption Management ----------

@router.post("/disruptions/reassign")
def trigger_disruption_reassign(
    req: DisruptionReassignRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    require_roles(user, {"admin", "staff", "mechanic"})
    payload = req.model_dump()
    if idempotency_key and not payload.get("idempotencyKey"):
        payload["idempotencyKey"] = idempotency_key
    return service.handle_disruption(db, payload, user=user)


@router.get("/disruptions")
def list_disruption_events(
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    require_roles(user, {"admin", "staff", "mechanic", "instructor"})
    events = db.query(DisruptionEvent).order_by(DisruptionEvent.processed_at.desc()).all()
    return [
        {
            "eventId": e.id,
            "disruptionType": e.disruption_type,
            "targetId": e.target_id,
            "start": to_iso_ist(from_utc_naive_to_ist(e.start_dt)),
            "end": to_iso_ist(from_utc_naive_to_ist(e.end_dt)),
            "reason": e.reason,
            "processedAt": e.processed_at.isoformat(),
            **e.summary_json,
        }
        for e in events
    ]


# ---------- Module 10: Actual Driving Records & Driver Lookup ----------

@router.get("/driver-lookup")
def driver_lookup(
    timestamp: str = Query(..., description="ISO timestamp with offset (e.g. 2026-12-27T07:15:00+05:30)"),
    vehicleId: str | None = Query(default=None),
    regNo: str | None = Query(default=None),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    require_roles(user, {"admin", "staff", "mechanic", "instructor"})
    return service.lookup_driver(db, timestamp_iso=timestamp, vehicle_id=vehicleId, reg_no=regNo)
