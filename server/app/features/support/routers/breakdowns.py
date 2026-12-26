import json
import uuid
from collections import Counter
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Header, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, require_roles
from app.features.support.adapters.provider import get_operations_adapter
from app.features.support.models import Vehicle, VehicleBreakdown
from app.features.support.services.alerts_helper import IST, upsert_notification

router = APIRouter(tags=["support:breakdowns"])

Severity = Literal["low", "medium", "high", "critical"]
RepairStatus = Literal["reported", "in_repair", "repaired", "closed"]


class BreakdownCreate(CamelModel):
    vehicle_id: str
    location: str
    description: str
    severity: Severity = "high"
    reported_at: datetime | None = None
    disruption_id: str | None = None


class BreakdownUpdate(CamelModel):
    repair_status: RepairStatus
    repair_notes: str | None = None
    restore_vehicle: bool = True


class BreakdownOut(CamelModel):
    id: str
    disruption_id: str
    vehicle_id: str
    reported_by_user_id: str
    reported_by_name: str
    reported_at: datetime
    location: str
    description: str
    severity: str
    repair_status: str
    disruption_sync_status: str
    reassigned_lessons: list[dict]
    needs_rebooking_lessons: list[dict]
    repair_notes: str | None = None
    repaired_at: datetime | None = None
    idempotent_replay: bool = False


def _to_out(b: VehicleBreakdown, replay: bool = False) -> BreakdownOut:
    return BreakdownOut(
        id=b.id,
        disruption_id=b.disruption_id,
        vehicle_id=b.vehicle_id,
        reported_by_user_id=b.reported_by_user_id,
        reported_by_name=b.reported_by_name,
        reported_at=b.reported_at,
        location=b.location,
        description=b.description,
        severity=b.severity,
        repair_status=b.repair_status,
        disruption_sync_status=b.disruption_sync_status,
        reassigned_lessons=json.loads(b.reassigned_json or "[]"),
        needs_rebooking_lessons=json.loads(b.needs_rebooking_json or "[]"),
        repair_notes=b.repair_notes,
        repaired_at=b.repaired_at,
        idempotent_replay=replay,
    )


@router.get("/breakdowns", response_model=list[BreakdownOut])
def list_breakdowns(
    vehicle_id: str | None = Query(default=None, alias="vehicleId"),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff", "instructor", "mechanic")),
):
    q = db.query(VehicleBreakdown)
    if vehicle_id:
        q = q.filter(VehicleBreakdown.vehicle_id == vehicle_id)
    return [_to_out(b) for b in q.order_by(VehicleBreakdown.reported_at.desc()).all()]


@router.get("/breakdowns/stats")
def breakdown_stats(
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff", "mechanic")),
):
    all_b = db.query(VehicleBreakdown).all()
    counts = Counter(b.vehicle_id for b in all_b)
    return [
        {"vehicleId": vid, "breakdownCount": cnt}
        for vid, cnt in counts.most_common()
    ]


@router.post("/breakdowns", response_model=BreakdownOut, status_code=201)
def report_breakdown(
    payload: BreakdownCreate,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_roles("instructor")),
):
    disruption_id = (payload.disruption_id or idempotency_key or f"DSP-{uuid.uuid4().hex[:10].upper()}").strip()

    # Safe idempotent retry: return existing breakdown without re-dispatching disruption
    existing = db.query(VehicleBreakdown).filter(VehicleBreakdown.disruption_id == disruption_id).first()
    if existing:
        return _to_out(existing, replay=True)

    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not vehicle:
        raise AppError(404, "VEHICLE_NOT_FOUND", f"Vehicle '{payload.vehicle_id}' not found")

    active_breakdown = (
        db.query(VehicleBreakdown)
        .filter(
            VehicleBreakdown.vehicle_id == vehicle.id,
            VehicleBreakdown.repair_status.notin_(("repaired", "closed")),
        )
        .first()
    )
    if active_breakdown:
        raise AppError(
            409,
            "BREAKDOWN_ALREADY_ACTIVE",
            f"Vehicle '{vehicle.id}' already has an active breakdown awaiting repair and restore.",
        )

    reported_at = payload.reported_at or datetime.now(IST)
    if reported_at.tzinfo is None:
        reported_at = reported_at.replace(tzinfo=IST)

    # Immediately mark vehicle unavailable
    vehicle.status = "breakdown"

    ops = get_operations_adapter()
    sync_status = "synced"
    reassigned: list[dict] = []
    needs_rebooking: list[dict] = []
    try:
        ops.notify_vehicle_status_change(vehicle.id, "breakdown")
        result = ops.report_vehicle_disruption(
            disruption_id=disruption_id,
            vehicle_id=vehicle.id,
            reason=payload.description,
            reported_at=reported_at.isoformat(),
        )
        reassigned = result.get("reassignedLessons", [])
        needs_rebooking = result.get("needsRebookingLessons", [])
    except Exception:
        sync_status = "failed"

    brk = VehicleBreakdown(
        id=f"BRK-{uuid.uuid4().hex[:8].upper()}",
        disruption_id=disruption_id,
        vehicle_id=vehicle.id,
        reported_by_user_id=user.user_id,
        reported_by_name=user.name,
        reported_at=reported_at,
        location=payload.location.strip(),
        description=payload.description.strip(),
        severity=payload.severity,
        repair_status="reported",
        disruption_sync_status=sync_status,
        reassigned_json=json.dumps(reassigned),
        needs_rebooking_json=json.dumps(needs_rebooking),
    )
    db.add(brk)
    db.flush()

    # Notify maintenance staff (deduplicated by disruption_id)
    upsert_notification(
        db,
        dedupe_key=f"breakdown:{disruption_id}:mechanic",
        notification_type="vehicle_breakdown",
        title=f"BREAKDOWN: {vehicle.id} at {brk.location}",
        message=f"{brk.description}. Reassigned: {len(reassigned)}, Needs rebooking: {len(needs_rebooking)}.",
        recipient_role="mechanic",
        source_id=brk.id,
        due_at=reported_at,
    )

    # Notify affected learners
    for r in reassigned:
        upsert_notification(
            db,
            dedupe_key=f"breakdown:{disruption_id}:lesson:{r['lessonId']}",
            notification_type="rescheduled_lesson",
            title=f"Vehicle changed for lesson {r['lessonId']}",
            message=f"{vehicle.id} broke down. Your lesson has been moved to {r['newVehicleId']}. No credit lost.",
            learner_id=r.get("learnerId"),
            source_id=brk.id,
            due_at=reported_at,
        )
    for n in needs_rebooking:
        upsert_notification(
            db,
            dedupe_key=f"breakdown:{disruption_id}:lesson:{n['lessonId']}",
            notification_type="rescheduled_lesson",
            title=f"Lesson {n['lessonId']} needs rebooking",
            message=f"{vehicle.id} broke down and no alternate vehicle is free. Staff will contact you shortly. No credit lost.",
            learner_id=n.get("learnerId"),
            source_id=brk.id,
            due_at=reported_at,
        )

    db.commit()
    db.refresh(brk)
    return _to_out(brk, replay=False)


@router.patch("/breakdowns/{breakdown_id}", response_model=BreakdownOut)
def update_breakdown_repair(
    breakdown_id: str,
    payload: BreakdownUpdate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff", "mechanic")),
):
    brk = db.query(VehicleBreakdown).filter(VehicleBreakdown.id == breakdown_id).first()
    if not brk:
        raise AppError(404, "BREAKDOWN_NOT_FOUND", f"Breakdown '{breakdown_id}' not found")

    brk.repair_status = payload.repair_status
    if payload.repair_notes is not None:
        brk.repair_notes = payload.repair_notes

    if payload.repair_status in ("repaired", "closed"):
        brk.repaired_at = brk.repaired_at or datetime.now(IST)
        if payload.restore_vehicle:
            vehicle = db.query(Vehicle).filter(Vehicle.id == brk.vehicle_id).first()
            if vehicle and vehicle.status == "breakdown":
                vehicle.status = "available"
                get_operations_adapter().notify_vehicle_status_change(vehicle.id, "available")

    db.commit()
    db.refresh(brk)
    return _to_out(brk)
