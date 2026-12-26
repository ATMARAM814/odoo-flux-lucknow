"""Smart scheduling engine for FirstGear Operations.

Enforces:
- Operating hours [06:00, 20:00] Asia/Kolkata
- Lesson durations: scooter=30m, car=45m, refresher=60m
- Instructor shifts, qualifications, status, and leave windows
- Vehicle availability, type, and dual-control car requirement (via FleetAdapter)
- Half-open overlap rule [start, end): existingStart < newEnd AND existingEnd > newStart
- Alternative slot suggestions when a requested slot is unavailable
"""
from __future__ import annotations

from datetime import datetime, timedelta
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.time_utils import ensure_ist, parse_hhmm, to_iso_ist, to_utc_naive
from app.features.operations.adapters import FleetAdapter
from app.features.operations.models import Instructor, InstructorLeave, InstructorShift, Lesson

ACTIVE_SLOT_STATUSES = ("booked", "completed")
VEHICLE_REQUIRED_KINDS = {"trial", "road", "extra", "refresher", "rto"}
THEORY_GROUP_CAPACITY = 12


def default_duration_for(kind: str, vehicle_type: str) -> int:
    if kind == "refresher":
        return 60
    if kind in ("theory", "simulator"):
        return 45
    if vehicle_type == "scooter":
        return 30
    return 45


def validate_operating_hours(start_dt: datetime, end_dt: datetime) -> None:
    settings = get_settings()
    s = ensure_ist(start_dt)
    e = ensure_ist(end_dt)
    if e <= s:
        raise AppError(422, "INVALID_INTERVAL", "Lesson end time must be after start time")
    if s.date() != e.date():
        raise AppError(422, "INVALID_OPERATING_HOURS", "Lesson must start and end on the same calendar day")
    open_dt = s.replace(hour=settings.operating_start_hour, minute=0, second=0, microsecond=0)
    close_dt = s.replace(hour=settings.operating_end_hour, minute=0, second=0, microsecond=0)
    if s < open_dt or e > close_dt:
        raise AppError(
            422,
            "OUTSIDE_OPERATING_HOURS",
            f"Lessons must fit entirely within {settings.operating_start_hour:02d}:00–{settings.operating_end_hour:02d}:00 Asia/Kolkata",
        )


def instructor_has_shift(db: Session, instructor_id: str, start_dt: datetime, end_dt: datetime) -> str | None:
    s = ensure_ist(start_dt)
    e = ensure_ist(end_dt)
    date_str = s.date().isoformat()
    dow = s.weekday()
    shifts = (
        db.query(InstructorShift)
        .filter(
            InstructorShift.instructor_id == instructor_id,
            InstructorShift.day_of_week == dow,
            InstructorShift.is_active.is_(True),
        )
        .all()
    )
    for sh in shifts:
        sh_start = parse_hhmm(date_str, sh.start_time)
        sh_end = parse_hhmm(date_str, sh.end_time)
        if s >= sh_start and e <= sh_end:
            return sh.shift_type
    return None


def instructor_on_leave(db: Session, instructor_id: str, start_dt: datetime, end_dt: datetime) -> bool:
    s_utc = to_utc_naive(start_dt)
    e_utc = to_utc_naive(end_dt)
    conflict = (
        db.query(InstructorLeave)
        .filter(
            InstructorLeave.instructor_id == instructor_id,
            InstructorLeave.status == "approved",
            InstructorLeave.start_dt < e_utc,
            InstructorLeave.end_dt > s_utc,
        )
        .first()
    )
    return conflict is not None


def check_resource_conflicts(
    db: Session,
    *,
    start_dt: datetime,
    end_dt: datetime,
    instructor_id: str | None,
    vehicle_id: str | None,
    learner_id: str | None,
    exclude_lesson_id: str | None = None,
    kind: str = "road",
) -> list[str]:
    """Returns a list of human-readable conflict codes if any resource overlaps [start, end)."""
    s_utc = to_utc_naive(start_dt)
    e_utc = to_utc_naive(end_dt)
    conflicts: list[str] = []

    base_q = db.query(Lesson).filter(
        Lesson.status.in_(ACTIVE_SLOT_STATUSES),
        Lesson.scheduled_start < e_utc,
        Lesson.scheduled_end > s_utc,
    )
    if exclude_lesson_id:
        base_q = base_q.filter(Lesson.id != exclude_lesson_id)

    if instructor_id:
        ins_hits = base_q.filter(Lesson.instructor_id == instructor_id).all()
        if kind == "theory":
            # Group theory sessions share an instructor up to THEORY_GROUP_CAPACITY,
            # but cannot overlap an exclusive non-theory lesson.
            non_theory = [h for h in ins_hits if h.kind != "theory"]
            if non_theory:
                conflicts.append(f"INSTRUCTOR_CONFLICT:{instructor_id} booked on {non_theory[0].id}")
            elif len(ins_hits) >= THEORY_GROUP_CAPACITY:
                conflicts.append(f"THEORY_CAPACITY_FULL:{instructor_id} ({THEORY_GROUP_CAPACITY}/{THEORY_GROUP_CAPACITY})")
        elif ins_hits:
            conflicts.append(f"INSTRUCTOR_CONFLICT:{instructor_id} booked on {ins_hits[0].id}")

    if vehicle_id:
        hit = base_q.filter(Lesson.vehicle_id == vehicle_id).first()
        if hit:
            conflicts.append(f"VEHICLE_CONFLICT:{vehicle_id} booked on {hit.id}")

    if learner_id:
        hit = base_q.filter(Lesson.learner_id == learner_id).first()
        if hit:
            conflicts.append(f"LEARNER_CONFLICT:{learner_id} booked on {hit.id}")

    return conflicts


def find_available_slots(
    db: Session,
    *,
    date_str: str,
    vehicle_type: str,
    duration_min: int | None = None,
    kind: str = "road",
    preferred_gender: str | None = None,
    vehicle_id: str | None = None,
    instructor_id: str | None = None,
    learner_id: str | None = None,
    step_min: int | None = None,
    limit: int = 80,
    skip_past: bool = False,
) -> list[dict]:
    """Returns valid, conflict-free (start, end, vehicleId, instructorId) combinations."""
    from app.core.time_utils import now_ist

    settings = get_settings()
    dur = duration_min or default_duration_for(kind, vehicle_type)
    step = step_min or dur  # Adjacent grid matching lesson duration

    current_ist = now_ist()
    if skip_past and date_str < current_ist.date().isoformat():
        return []

    instructors_q = db.query(Instructor).filter(Instructor.status == "active")
    if instructor_id:
        instructors_q = instructors_q.filter(Instructor.id == instructor_id)
    if preferred_gender:
        instructors_q = instructors_q.filter(Instructor.gender == preferred_gender)
    instructors = [
        ins for ins in instructors_q.all()
        if vehicle_type in (ins.vehicle_types or [])
    ]
    # Restrict available booking slots to instructors who have a real account in core_users
    try:
        from sqlalchemy import text as _text
        acct_rows = db.execute(
            _text("SELECT instructor_id FROM core_users WHERE role = 'instructor' AND instructor_id IS NOT NULL")
        ).fetchall()
        real_ins_ids = {r[0] for r in acct_rows if r[0]}
        if real_ins_ids:
            instructors = [ins for ins in instructors if ins.id in real_ins_ids]
    except Exception:
        # Isolated SQLite unit tests may not include core_users
        pass
    if not instructors:
        return []

    requires_vehicle = kind in VEHICLE_REQUIRED_KINDS
    vehicles: list[dict] = []
    if requires_vehicle:
        fleet = FleetAdapter()
        all_vehicles = fleet.list_vehicles(vehicle_type=vehicle_type, only_available=True)
        if vehicle_type == "car":
            all_vehicles = [v for v in all_vehicles if v.get("dualControl", True)]
        if vehicle_id:
            all_vehicles = [v for v in all_vehicles if v["id"] == vehicle_id]
        vehicles = all_vehicles
        if not vehicles:
            return []

    day_start = parse_hhmm(date_str, f"{settings.operating_start_hour:02d}:00")
    day_end = parse_hhmm(date_str, f"{settings.operating_end_hour:02d}:00")

    # Pre-load day's lessons, leaves, AND active shifts once to eliminate N+1 queries
    day_start_utc = to_utc_naive(day_start)
    day_end_utc = to_utc_naive(day_end)
    dow = day_start.weekday()
    ins_ids = [ins.id for ins in instructors]
    all_shifts = (
        db.query(InstructorShift)
        .filter(
            InstructorShift.instructor_id.in_(ins_ids),
            InstructorShift.day_of_week == dow,
            InstructorShift.is_active.is_(True),
        )
        .all()
    )
    shifts_by_ins: dict[str, list[tuple[datetime, datetime, str]]] = {}
    for sh in all_shifts:
        shifts_by_ins.setdefault(sh.instructor_id, []).append(
            (parse_hhmm(date_str, sh.start_time), parse_hhmm(date_str, sh.end_time), sh.shift_type)
        )
    booked_lessons = (
        db.query(Lesson)
        .filter(
            Lesson.status.in_(ACTIVE_SLOT_STATUSES),
            Lesson.scheduled_start < day_end_utc,
            Lesson.scheduled_end > day_start_utc,
        )
        .all()
    )
    leaves = (
        db.query(InstructorLeave)
        .filter(
            InstructorLeave.status == "approved",
            InstructorLeave.start_dt < day_end_utc,
            InstructorLeave.end_dt > day_start_utc,
        )
        .all()
    )

    slots: list[dict] = []
    cursor = day_start
    while cursor + timedelta(minutes=dur) <= day_end:
        slot_end = cursor + timedelta(minutes=dur)
        if skip_past and date_str == current_ist.date().isoformat() and cursor <= current_ist:
            cursor += timedelta(minutes=step)
            continue
        s_utc = to_utc_naive(cursor)
        e_utc = to_utc_naive(slot_end)

        # Skip if learner already has a lesson overlapping this window
        if learner_id and any(
            l.learner_id == learner_id and l.scheduled_start < e_utc and l.scheduled_end > s_utc
            for l in booked_lessons
        ):
            cursor += timedelta(minutes=step)
            continue

        free_instructors = []
        for ins in instructors:
            shift_type = next(
                (st for sh_start, sh_end, st in shifts_by_ins.get(ins.id, ()) if cursor >= sh_start and slot_end <= sh_end),
                None,
            )
            if not shift_type:
                continue
            if any(lv.instructor_id == ins.id and lv.start_dt < e_utc and lv.end_dt > s_utc for lv in leaves):
                continue
            ins_overlapping = [
                l for l in booked_lessons
                if l.instructor_id == ins.id and l.scheduled_start < e_utc and l.scheduled_end > s_utc
            ]
            if kind == "theory":
                # Allow group theory classes up to THEORY_GROUP_CAPACITY if no non-theory overlap
                if any(l.kind != "theory" for l in ins_overlapping) or len(ins_overlapping) >= THEORY_GROUP_CAPACITY:
                    continue
            elif ins_overlapping:
                continue
            free_instructors.append((ins, shift_type))

        if not free_instructors:
            cursor += timedelta(minutes=step)
            continue

        if requires_vehicle:
            free_vehicles = [
                v for v in vehicles
                if not any(l.vehicle_id == v["id"] and l.scheduled_start < e_utc and l.scheduled_end > s_utc for l in booked_lessons)
            ]
            if not free_vehicles:
                cursor += timedelta(minutes=step)
                continue
            # Emit best pairing per instructor/vehicle up to limit
            for ins, shift_type in free_instructors:
                v = free_vehicles[0]
                slots.append({
                    "start": to_iso_ist(cursor),
                    "end": to_iso_ist(slot_end),
                    "vehicleId": v["id"],
                    "vehicleRegNo": v.get("regNo"),
                    "vehicleLabel": v.get("label"),
                    "instructorId": ins.id,
                    "instructorName": ins.name,
                    "instructorGender": ins.gender,
                    "shiftType": shift_type,
                })
                if len(slots) >= limit:
                    return slots
        else:
            for ins, shift_type in free_instructors:
                slots.append({
                    "start": to_iso_ist(cursor),
                    "end": to_iso_ist(slot_end),
                    "vehicleId": None,
                    "vehicleRegNo": None,
                    "vehicleLabel": None,
                    "instructorId": ins.id,
                    "instructorName": ins.name,
                    "instructorGender": ins.gender,
                    "shiftType": shift_type,
                })
                if len(slots) >= limit:
                    return slots

        cursor += timedelta(minutes=step)

    return slots


def suggest_alternatives(
    db: Session,
    *,
    requested_start: datetime,
    vehicle_type: str,
    duration_min: int,
    kind: str = "road",
    preferred_gender: str | None = None,
    learner_id: str | None = None,
    max_suggestions: int = 5,
) -> list[dict]:
    date_str = ensure_ist(requested_start).date().isoformat()
    candidates = find_available_slots(
        db,
        date_str=date_str,
        vehicle_type=vehicle_type,
        duration_min=duration_min,
        kind=kind,
        preferred_gender=preferred_gender,
        learner_id=learner_id,
        limit=60,
    )
    req_iso = to_iso_ist(requested_start)
    # Sort by closeness to requested start time
    candidates.sort(key=lambda s: abs((datetime.fromisoformat(s["start"]) - datetime.fromisoformat(req_iso)).total_seconds()))
    return candidates[:max_suggestions]
