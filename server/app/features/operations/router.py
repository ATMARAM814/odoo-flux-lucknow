"""FastAPI router for FirstGear Operations (/api/v1/operations/*)."""
from __future__ import annotations

from datetime import datetime
from typing import Any
from fastapi import APIRouter, Depends, Header, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.security import CurrentUser, get_current_user


def require_roles(user: CurrentUser, allowed: set[str]) -> None:
    if user.role not in allowed:
        raise AppError(403, "FORBIDDEN", f"Role '{user.role}' is not permitted to perform this action")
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
        "owner": "operations",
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
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    vehicles = FleetAdapter().list_vehicles(vehicle_type=vehicleType, only_available=onlyAvailable)
    if user.role == "instructor":
        # Instructors see ONLY their own currently assigned / running vehicle(s), never the full fleet
        assigned_ids = {
            row[0]
            for row in db.query(Lesson.vehicle_id)
            .filter(
                Lesson.instructor_id == user.instructorId,
                Lesson.status.in_(("booked", "completed")),
                Lesson.vehicle_id.is_not(None),
            )
            .distinct()
            .all()
        }
        return [v for v in vehicles if v["id"] in assigned_ids]
    return vehicles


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
    user: CurrentUser = Depends(get_current_user),
):
    q = db.query(Instructor)
    if user.role == "instructor":
        if not user.instructorId:
            return []
        q = q.filter(Instructor.id == user.instructorId)
    if gender:
        q = q.filter(Instructor.gender == gender)
    if status_filter:
        q = q.filter(Instructor.status == status_filter)
    rows = q.order_by(Instructor.id.asc()).all()
    if user.role in ("admin", "staff"):
        from app.core.models import User as CoreUser

        linked_ids = {
            u.instructor_id
            for u in db.query(CoreUser)
            .filter(CoreUser.role == "instructor", CoreUser.instructor_id.is_not(None))
            .all()
        }
        rows = [r for r in rows if r.id in linked_ids]
    if vehicleType:
        rows = [r for r in rows if vehicleType in (r.vehicle_types or [])]
    return [service.serialize_instructor(db, ins) for ins in rows]


@router.get("/instructors/{instructor_id}")
def get_instructor(
    instructor_id: str,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    if user.role == "instructor" and user.instructorId != instructor_id:
        raise AppError(403, "FORBIDDEN", "Instructors can only view their own profile")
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
    shift_defs = {
        "morning": ("06:00", "13:00"),
        "evening": ("13:00", "20:00"),
    }
    for st in dict.fromkeys(req.shifts or ["morning", "evening"]):
        if st not in shift_defs:
            continue
        start_t, end_t = shift_defs[st]
        for day in range(7):
            db.add(
                InstructorShift(
                    id=f"SH-{iid}-{day}-{st}",
                    instructor_id=iid,
                    day_of_week=day,
                    shift_type=st,
                    start_time=start_t,
                    end_time=end_t,
                    is_active=True,
                )
            )
    db.commit()
    return service.serialize_instructor(db, ins)


@router.patch("/instructors/{instructor_id}")
def update_instructor(
    instructor_id: str,
    req: InstructorUpdateRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    require_roles(user, {"admin", "staff", "instructor"})
    if user.role == "instructor" and user.instructorId != instructor_id:
        raise AppError(403, "FORBIDDEN", "Instructors can only edit their own profile")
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
    # Instructors cannot change their own pay rate or employment status
    if user.role == "instructor":
        data.pop("hourlyRatePaise", None)
        data.pop("status", None)
    for k, v in data.items():
        setattr(ins, mapping[k], v)
    db.commit()
    return service.serialize_instructor(db, ins)


@router.get("/instructor-dashboard")
def get_instructor_dashboard(
    instructorId: str | None = Query(default=None),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    """Returns current/past students, upcoming lessons, and feedback written by the instructor."""
    from app.features.operations.models import LessonFeedback

    require_roles(user, {"admin", "staff", "instructor"})
    if user.role == "instructor":
        target_id = user.instructorId
        if instructorId and instructorId != target_id:
            raise AppError(403, "FORBIDDEN", "Instructors can only view their own dashboard")
    else:
        target_id = instructorId or user.instructorId or "I02"

    ins = db.get(Instructor, target_id) if target_id else None
    if not ins:
        raise AppError(404, "INSTRUCTOR_NOT_FOUND", f"Instructor '{target_id}' not found")

    lessons = (
        db.query(Lesson)
        .filter(Lesson.instructor_id == ins.id)
        .order_by(Lesson.scheduled_start.asc())
        .all()
    )
    feedbacks = (
        db.query(LessonFeedback)
        .filter(LessonFeedback.instructor_id == ins.id)
        .order_by(LessonFeedback.created_at.desc())
        .all()
    )
    fb_by_lesson: dict[str, dict[str, Any]] = {}
    for fb in feedbacks:
        fb_by_lesson[fb.lesson_id] = {
            "id": fb.id,
            "lessonId": fb.lesson_id,
            "learnerId": fb.learner_id,
            "topicsCovered": list(fb.topics_covered or []),
            "strengths": fb.strengths,
            "weaknesses": fb.weaknesses,
            "mistakes": fb.mistakes,
            "feedbackText": fb.feedback_text,
            "recommendedNextPractice": fb.recommended_next_practice,
            "createdAt": fb.created_at.isoformat(),
            "skillRatings": [
                {
                    "skillCode": sr.skill_code,
                    "skillLabel": sr.skill_label,
                    "rating": sr.rating,
                    "practised": sr.practised,
                    "notes": sr.notes,
                }
                for sr in fb.ratings
            ],
        }

    office = OfficeAdapter()
    fleet = FleetAdapter()
    learner_map = {l["id"]: l for l in office.list_learners()}
    vehicle_map = {v["id"]: v for v in fleet.list_vehicles()}

    upcoming_lessons: list[dict[str, Any]] = []
    past_lessons: list[dict[str, Any]] = []
    current_learner_ids: set[str] = set()
    past_learner_ids: set[str] = set()
    students_map: dict[str, dict[str, Any]] = {}

    for l in lessons:
        ser = service.serialize_lesson(db, l, learner_map=learner_map, vehicle_map=vehicle_map, instructor_map={ins.id: ins})
        ser["feedback"] = fb_by_lesson.get(l.id)
        lid = l.learner_id
        if lid not in students_map:
            lrn = learner_map.get(lid, {"id": lid, "name": lid, "phone": "—"})
            students_map[lid] = {
                "learner": lrn,
                "status": "current" if l.status == "booked" else "past",
                "upcomingLessons": [],
                "completedLessons": [],
                "feedbackWritten": [],
                "lastVehicleId": l.vehicle_id,
            }
        entry = students_map[lid]
        if l.status == "booked":
            current_learner_ids.add(lid)
            entry["status"] = "current"
            entry["upcomingLessons"].append(ser)
            upcoming_lessons.append(ser)
        elif l.status == "completed":
            past_learner_ids.add(lid)
            entry["completedLessons"].append(ser)
            past_lessons.append(ser)
        if l.vehicle_id:
            entry["lastVehicleId"] = l.vehicle_id
        if ser["feedback"]:
            entry["feedbackWritten"].append(ser["feedback"])

    assigned_vehicle_ids = {l.vehicle_id for l in lessons if l.vehicle_id and l.status in ("booked", "completed")}
    running_vehicles = [v for v in vehicle_map.values() if v["id"] in assigned_vehicle_ids]

    return {
        "instructor": service.serialize_instructor(db, ins),
        "stats": {
            "currentStudentsCount": len(current_learner_ids),
            "pastStudentsCount": len(past_learner_ids),
            "totalUniqueStudents": len(students_map),
            "upcomingLessonsCount": len(upcoming_lessons),
            "completedLessonsCount": len(past_lessons),
            "feedbackWrittenCount": len(fb_by_lesson),
        },
        "runningVehicles": running_vehicles,
        "upcomingLessons": upcoming_lessons,
        "pastLessons": list(reversed(past_lessons)),
        "students": list(students_map.values()),
    }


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


@router.delete("/instructors/{instructor_id}/leaves/{leave_id}")
@router.post("/instructors/{instructor_id}/leaves/{leave_id}/end")
def end_instructor_leave(
    instructor_id: str,
    leave_id: str,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    require_roles(user, {"admin", "staff", "instructor"})
    if user.role == "instructor" and user.instructorId != instructor_id:
        raise AppError(403, "FORBIDDEN", "Instructors can only end their own leave")
    ins = db.get(Instructor, instructor_id)
    if not ins:
        raise AppError(404, "INSTRUCTOR_NOT_FOUND", f"Instructor '{instructor_id}' not found")
    lv = (
        db.query(InstructorLeave)
        .filter(InstructorLeave.id == leave_id, InstructorLeave.instructor_id == instructor_id)
        .first()
    )
    if not lv:
        raise AppError(404, "LEAVE_NOT_FOUND", f"Leave '{leave_id}' not found for instructor '{instructor_id}'")
    lv.status = "ended"
    db.flush()
    remaining_approved = (
        db.query(InstructorLeave)
        .filter(InstructorLeave.instructor_id == instructor_id, InstructorLeave.status == "approved")
        .count()
    )
    if remaining_approved == 0 and ins.status == "on_leave":
        ins.status = "active"
    db.commit()
    return service.serialize_instructor(db, ins)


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
        skip_past=(_user.role == "learner"),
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
    elif user.role == "instructor":
        if instructorId and instructorId != user.instructorId:
            raise AppError(403, "FORBIDDEN", "Instructors can only view their own assigned lessons")
        instructorId = user.instructorId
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
    require_roles(user, {"admin", "staff"})
    payload = req.model_dump()
    if idempotency_key and not payload.get("idempotencyKey"):
        payload["idempotencyKey"] = idempotency_key
    return service.handle_disruption(db, payload, user=user)


@router.get("/disruptions")
def list_disruption_events(
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    require_roles(user, {"admin", "staff", "instructor"})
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
    require_roles(user, {"admin", "staff", "instructor"})
    return service.lookup_driver(db, timestamp_iso=timestamp, vehicle_id=vehicleId, reg_no=regNo)


from pydantic import BaseModel


class CreateInstructorAccountRequest(BaseModel):
    email: str
    password: str
    name: str | None = None
    phone: str | None = None


@router.post("/instructors/{instructor_id}/account", status_code=201)
def create_instructor_account(
    instructor_id: str,
    payload: CreateInstructorAccountRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    import uuid
    from app.core.models import User
    from app.core.security import hash_password

    require_roles(user, {"admin", "staff"})
    ins = db.query(Instructor).filter(Instructor.id == instructor_id).first()
    if not ins:
        raise AppError(404, "INSTRUCTOR_NOT_FOUND", f"Instructor '{instructor_id}' not found")

    email = payload.email.strip().lower()
    if "@" not in email or "." not in email:
        raise AppError(422, "INVALID_EMAIL", "Please enter a valid email address")
    if len(payload.password) < 6:
        raise AppError(422, "WEAK_PASSWORD", "Password must be at least 6 characters")
    if db.query(User).filter(User.email == email).first():
        raise AppError(409, "EMAIL_EXISTS", f"Account '{email}' already exists")

    u = User(
        id=f"U-{uuid.uuid4().hex[:8].upper()}",
        email=email,
        name=(payload.name or ins.name).strip(),
        role="instructor",
        password_hash=hash_password(payload.password),
        phone=(payload.phone or ins.phone or "").strip() or None,
        instructor_id=ins.id,
        learner_id=None,
        linked_learner_ids=None,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return {
        "id": u.id,
        "email": u.email,
        "name": u.name,
        "role": u.role,
        "instructorId": u.instructor_id,
    }
