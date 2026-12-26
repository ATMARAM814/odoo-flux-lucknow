from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, get_current_user, require_roles
from app.features.support.adapters.provider import get_operations_adapter
from app.features.support.models import (
    FuelLog,
    MaintenanceRecord,
    TrafficFine,
    Vehicle,
    VehicleBreakdown,
    VehicleDocument,
)

router = APIRouter(tags=["support:fleet"])

VehicleStatus = Literal["available", "in_use", "under_maintenance", "breakdown", "inactive"]
VehicleType = Literal["car", "scooter"]


class VehicleOut(CamelModel):
    id: str
    registration_number: str
    vehicle_type: str
    manufacturer: str
    model: str
    dual_control: bool
    condition: str
    status: str
    insurance_provider: str | None = None
    insurance_policy_no: str | None = None
    insurance_expiry: date | None = None
    next_service_date: date | None = None
    odometer_km: int
    notes: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class VehicleCreate(CamelModel):
    id: str
    registration_number: str
    vehicle_type: VehicleType
    manufacturer: str
    model: str
    dual_control: bool = False
    condition: str = "good"
    status: VehicleStatus = "available"
    insurance_provider: str | None = None
    insurance_policy_no: str | None = None
    insurance_expiry: date | None = None
    next_service_date: date | None = None
    odometer_km: int = 0
    notes: str | None = None


class VehicleUpdate(CamelModel):
    registration_number: str | None = None
    manufacturer: str | None = None
    model: str | None = None
    dual_control: bool | None = None
    condition: str | None = None
    status: VehicleStatus | None = None
    insurance_provider: str | None = None
    insurance_policy_no: str | None = None
    insurance_expiry: date | None = None
    next_service_date: date | None = None
    odometer_km: int | None = None
    notes: str | None = None


class VehicleSummaryStats(CamelModel):
    total: int
    cars: int
    scooters: int
    available: int
    in_use: int
    under_maintenance: int
    breakdown: int
    inactive: int


@router.get("/vehicles", response_model=list[VehicleOut])
def list_vehicles(
    vehicle_type: str | None = Query(default=None, alias="vehicleType"),
    status: str | None = Query(default=None),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(get_current_user),
):
    q = db.query(Vehicle)
    if vehicle_type:
        q = q.filter(Vehicle.vehicle_type == vehicle_type)
    if status:
        q = q.filter(Vehicle.status == status)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (Vehicle.id.ilike(like))
            | (Vehicle.registration_number.ilike(like))
            | (Vehicle.manufacturer.ilike(like))
            | (Vehicle.model.ilike(like))
        )
    return q.order_by(Vehicle.id).all()


@router.get("/vehicles/stats", response_model=VehicleSummaryStats)
def get_fleet_stats(
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(get_current_user),
):
    all_v = db.query(Vehicle).all()
    return VehicleSummaryStats(
        total=len(all_v),
        cars=sum(1 for v in all_v if v.vehicle_type == "car"),
        scooters=sum(1 for v in all_v if v.vehicle_type == "scooter"),
        available=sum(1 for v in all_v if v.status == "available"),
        in_use=sum(1 for v in all_v if v.status == "in_use"),
        under_maintenance=sum(1 for v in all_v if v.status == "under_maintenance"),
        breakdown=sum(1 for v in all_v if v.status == "breakdown"),
        inactive=sum(1 for v in all_v if v.status == "inactive"),
    )


@router.get("/vehicles/available", response_model=list[VehicleOut])
def list_available_vehicles(
    vehicle_type: str | None = Query(default=None, alias="vehicleType"),
    db: Session = Depends(get_db),
):
    """Public/peer integration endpoint for Rutraj's scheduling engine."""
    q = db.query(Vehicle).filter(Vehicle.status == "available")
    if vehicle_type:
        q = q.filter(Vehicle.vehicle_type == vehicle_type)
    return q.order_by(Vehicle.id).all()


@router.get("/vehicles/{vehicle_id}")
def get_vehicle_detail(
    vehicle_id: str,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(get_current_user),
):
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not v:
        raise AppError(404, "VEHICLE_NOT_FOUND", f"Vehicle '{vehicle_id}' not found")

    ops = get_operations_adapter()
    bookings = ops.get_lessons(vehicle_id=vehicle_id)
    doc_count = db.query(VehicleDocument).filter(VehicleDocument.vehicle_id == vehicle_id).count()
    maint_count = db.query(MaintenanceRecord).filter(MaintenanceRecord.vehicle_id == vehicle_id).count()
    fuel_total = sum(
        x.total_cost_paise for x in db.query(FuelLog).filter(FuelLog.vehicle_id == vehicle_id).all()
    )
    breakdown_count = db.query(VehicleBreakdown).filter(VehicleBreakdown.vehicle_id == vehicle_id).count()
    fine_count = db.query(TrafficFine).filter(TrafficFine.vehicle_id == vehicle_id).count()

    data = VehicleOut.model_validate(v).model_dump(by_alias=True)
    data["bookings"] = bookings
    data["counts"] = {
        "documents": doc_count,
        "maintenance": maint_count,
        "fuelTotalPaise": fuel_total,
        "breakdowns": breakdown_count,
        "fines": fine_count,
    }
    return data


@router.post("/vehicles", response_model=VehicleOut, status_code=201)
def create_vehicle(
    payload: VehicleCreate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    vid = payload.id.strip().upper()
    if db.query(Vehicle).filter(Vehicle.id == vid).first():
        raise AppError(409, "VEHICLE_EXISTS", f"Vehicle ID '{vid}' already exists")
    reg = payload.registration_number.strip().upper()
    if db.query(Vehicle).filter(Vehicle.registration_number == reg).first():
        raise AppError(409, "REGISTRATION_EXISTS", f"Registration '{reg}' already exists")
    if payload.insurance_expiry and payload.insurance_expiry <= date.today():
        raise AppError(409, "INSURANCE_EXPIRED", "Insurance expiry date must be a future date")
    if payload.next_service_date and payload.next_service_date <= date.today():
        raise AppError(422, "INVALID_NEXT_SERVICE_DATE", "Next service due date must be a future date")


    v = Vehicle(
        id=vid,
        registration_number=reg,
        vehicle_type=payload.vehicle_type,
        manufacturer=payload.manufacturer.strip(),
        model=payload.model.strip(),
        dual_control=payload.dual_control,
        condition=payload.condition,
        status=payload.status,
        insurance_provider=payload.insurance_provider,
        insurance_policy_no=payload.insurance_policy_no,
        insurance_expiry=payload.insurance_expiry,
        next_service_date=payload.next_service_date,
        odometer_km=payload.odometer_km,
        notes=payload.notes,
    )
    db.add(v)
    db.commit()
    db.refresh(v)
    return v


@router.patch("/vehicles/{vehicle_id}", response_model=VehicleOut)
def update_vehicle(
    vehicle_id: str,
    payload: VehicleUpdate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff", "mechanic")),
):
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not v:
        raise AppError(404, "VEHICLE_NOT_FOUND", f"Vehicle '{vehicle_id}' not found")

    old_status = v.status
    updates = payload.model_dump(exclude_unset=True)
    if "registration_number" in updates and updates["registration_number"]:
        new_reg = updates["registration_number"].strip().upper()
        conflict = (
            db.query(Vehicle)
            .filter(Vehicle.registration_number == new_reg, Vehicle.id != vehicle_id)
            .first()
        )
        if conflict:
            raise AppError(409, "REGISTRATION_EXISTS", f"Registration '{new_reg}' already exists")
        updates["registration_number"] = new_reg

    for key, val in updates.items():
        setattr(v, key, val)

    db.commit()
    db.refresh(v)

    if old_status != v.status:
        get_operations_adapter().notify_vehicle_status_change(v.id, v.status)

    return v


@router.delete("/vehicles/{vehicle_id}", status_code=204)
def delete_vehicle(
    vehicle_id: str,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin")),
):
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not v:
        raise AppError(404, "VEHICLE_NOT_FOUND", f"Vehicle '{vehicle_id}' not found")
    db.delete(v)
    db.commit()
    return None
