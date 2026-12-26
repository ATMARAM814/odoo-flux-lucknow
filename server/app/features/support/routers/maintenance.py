import uuid
from datetime import date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, require_roles
from app.features.support.adapters.provider import get_operations_adapter
from app.features.support.models import MaintenanceRecord, Vehicle
from app.features.support.services.alerts_helper import IST, cancel_notification_by_key, upsert_notification

router = APIRouter(tags=["support:maintenance"])

MaintenanceType = Literal["scheduled_service", "repair", "inspection", "tyre", "battery"]
MaintenanceStatus = Literal["scheduled", "in_progress", "completed", "cancelled"]


class MaintenanceOut(CamelModel):
    id: str
    vehicle_id: str
    maintenance_type: str
    title: str
    description: str | None = None
    status: str
    scheduled_date: date
    started_at: datetime | None = None
    completed_at: datetime | None = None
    next_service_date: date | None = None
    cost_paise: int
    downtime_hours: float
    technician_name: str | None = None
    assigned_staff_id: str | None = None
    notes: str | None = None
    created_at: datetime | None = None


class MaintenanceCreate(CamelModel):
    vehicle_id: str
    maintenance_type: MaintenanceType = "scheduled_service"
    title: str
    description: str | None = None
    status: MaintenanceStatus = "scheduled"
    scheduled_date: date
    next_service_date: date | None = None
    cost_paise: int = 0
    downtime_hours: float = 0.0
    technician_name: str | None = None
    notes: str | None = None


class MaintenanceUpdate(CamelModel):
    title: str | None = None
    description: str | None = None
    status: MaintenanceStatus | None = None
    scheduled_date: date | None = None
    next_service_date: date | None = None
    cost_paise: int | None = None
    downtime_hours: float | None = None
    technician_name: str | None = None
    notes: str | None = None
    completed_at: datetime | None = None
    restore_vehicle: bool = True


def _apply_vehicle_blocking(db: Session, vehicle: Vehicle, rec: MaintenanceRecord) -> None:
    ops = get_operations_adapter()
    if rec.status == "in_progress":
        rec.started_at = rec.started_at or datetime.now(IST)
        vehicle.status = "under_maintenance"
        ops.notify_vehicle_status_change(vehicle.id, "under_maintenance")
    elif rec.status == "completed":
        rec.completed_at = rec.completed_at or datetime.now(IST)
        if rec.next_service_date:
            vehicle.next_service_date = rec.next_service_date
            upsert_notification(
                db,
                dedupe_key=f"maintenance-due:{vehicle.id}:{rec.next_service_date.isoformat()}",
                notification_type="maintenance",
                title=f"Next service due for {vehicle.id}",
                message=f"Vehicle {vehicle.id} is due for service on {rec.next_service_date.isoformat()}.",
                recipient_role="mechanic",
                source_id=rec.id,
                due_at=datetime.combine(rec.next_service_date - timedelta(days=7), datetime.min.time(), tzinfo=IST),
            )
        cancel_notification_by_key(db, f"maintenance-scheduled:{rec.id}")
    elif rec.status == "cancelled":
        cancel_notification_by_key(db, f"maintenance-scheduled:{rec.id}")


@router.get("/maintenance", response_model=list[MaintenanceOut])
def list_maintenance(
    vehicle_id: str | None = Query(default=None, alias="vehicleId"),
    status: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff", "mechanic")),
):
    q = db.query(MaintenanceRecord)
    if vehicle_id:
        q = q.filter(MaintenanceRecord.vehicle_id == vehicle_id)
    if status:
        q = q.filter(MaintenanceRecord.status == status)
    return q.order_by(MaintenanceRecord.scheduled_date.desc()).all()


@router.post("/maintenance", response_model=MaintenanceOut, status_code=201)
def create_maintenance(
    payload: MaintenanceCreate,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_roles("admin", "staff", "mechanic")),
):
    if payload.cost_paise < 0:
        raise AppError(422, "INVALID_COST", "Maintenance cost cannot be negative")
    if payload.next_service_date and payload.next_service_date <= date.today():
        raise AppError(422, "INVALID_NEXT_SERVICE_DATE", "Next service due date must be a future date")
    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not vehicle:
        raise AppError(404, "VEHICLE_NOT_FOUND", f"Vehicle '{payload.vehicle_id}' not found")

    rec = MaintenanceRecord(
        id=f"MNT-{uuid.uuid4().hex[:8].upper()}",
        vehicle_id=payload.vehicle_id,
        maintenance_type=payload.maintenance_type,
        title=payload.title.strip(),
        description=payload.description,
        status=payload.status,
        scheduled_date=payload.scheduled_date,
        next_service_date=payload.next_service_date,
        cost_paise=payload.cost_paise,
        downtime_hours=payload.downtime_hours,
        technician_name=payload.technician_name,
        assigned_staff_id=user.user_id,
        notes=payload.notes,
    )
    db.add(rec)
    db.flush()

    if rec.status == "scheduled":
        upsert_notification(
            db,
            dedupe_key=f"maintenance-scheduled:{rec.id}",
            notification_type="maintenance",
            title=f"Maintenance scheduled for {vehicle.id}",
            message=f"{rec.title} on {rec.scheduled_date.isoformat()} (tech: {rec.technician_name or 'Unassigned'}).",
            recipient_role="mechanic",
            source_id=rec.id,
            due_at=datetime.now(IST),
        )

    _apply_vehicle_blocking(db, vehicle, rec)
    db.commit()
    db.refresh(rec)
    return rec


@router.patch("/maintenance/{record_id}", response_model=MaintenanceOut)
def update_maintenance(
    record_id: str,
    payload: MaintenanceUpdate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff", "mechanic")),
):
    rec = db.query(MaintenanceRecord).filter(MaintenanceRecord.id == record_id).first()
    if not rec:
        raise AppError(404, "MAINTENANCE_NOT_FOUND", f"Maintenance record '{record_id}' not found")
    vehicle = db.query(Vehicle).filter(Vehicle.id == rec.vehicle_id).first()
    assert vehicle is not None

    updates = payload.model_dump(exclude_unset=True)
    restore = updates.pop("restore_vehicle", True)
    if "cost_paise" in updates and updates["cost_paise"] is not None and updates["cost_paise"] < 0:
        raise AppError(422, "INVALID_COST", "Maintenance cost cannot be negative")
    if "next_service_date" in updates and updates["next_service_date"] is not None and updates["next_service_date"] <= date.today():
        raise AppError(422, "INVALID_NEXT_SERVICE_DATE", "Next service due date must be a future date")

    for k, v in updates.items():
        setattr(rec, k, v)

    _apply_vehicle_blocking(db, vehicle, rec)
    if rec.status == "completed" and restore:
        other_active = (
            db.query(MaintenanceRecord)
            .filter(
                MaintenanceRecord.vehicle_id == vehicle.id,
                MaintenanceRecord.id != rec.id,
                MaintenanceRecord.status == "in_progress",
            )
            .count()
        )
        if other_active == 0 and vehicle.status == "under_maintenance":
            vehicle.status = "available"
            get_operations_adapter().notify_vehicle_status_change(vehicle.id, "available")

    db.commit()
    db.refresh(rec)
    return rec
