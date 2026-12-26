import uuid
from collections import defaultdict
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, require_roles
from app.features.support.models import FuelLog, MaintenanceRecord, Vehicle, VehicleBreakdown

router = APIRouter(tags=["support:fuel"])

ExpenseCategory = Literal["fuel", "repair", "maintenance", "wash", "toll", "other"]
FuelType = Literal["petrol", "diesel", "cng", "ev"]


class FuelLogOut(CamelModel):
    id: str
    vehicle_id: str
    expense_category: str
    entry_date: date
    fuel_type: str | None = None
    quantity_litres: float | None = None
    unit_price_paise: int | None = None
    total_cost_paise: int
    odometer_km: int | None = None
    vendor: str | None = None
    notes: str | None = None
    recorded_by_user_id: str | None = None
    created_at: datetime | None = None


class FuelLogCreate(CamelModel):
    vehicle_id: str
    expense_category: ExpenseCategory = "fuel"
    entry_date: date
    fuel_type: FuelType | None = None
    quantity_litres: float | None = None
    unit_price_paise: int | None = None
    total_cost_paise: int | None = None
    odometer_km: int | None = None
    vendor: str | None = None
    notes: str | None = None


class FleetCostRow(CamelModel):
    vehicle_id: str
    fuel_paise: int
    service_paise: int
    other_paise: int
    total_paise: int
    breakdown_count: int


@router.get("/fuel-logs", response_model=list[FuelLogOut])
def list_fuel_logs(
    vehicle_id: str | None = Query(default=None, alias="vehicleId"),
    category: str | None = Query(default=None),
    from_date: date | None = Query(default=None, alias="from"),
    to_date: date | None = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff", "mechanic")),
):
    q = db.query(FuelLog)
    if vehicle_id:
        q = q.filter(FuelLog.vehicle_id == vehicle_id)
    if category:
        q = q.filter(FuelLog.expense_category == category)
    if from_date:
        q = q.filter(FuelLog.entry_date >= from_date)
    if to_date:
        q = q.filter(FuelLog.entry_date <= to_date)
    return q.order_by(FuelLog.entry_date.desc(), FuelLog.created_at.desc()).all()


@router.post("/fuel-logs", response_model=FuelLogOut, status_code=201)
def create_fuel_log(
    payload: FuelLogCreate,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_roles("admin", "staff", "mechanic")),
):
    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not vehicle:
        raise AppError(404, "VEHICLE_NOT_FOUND", f"Vehicle '{payload.vehicle_id}' not found")

    total = payload.total_cost_paise
    if total is None:
        if payload.quantity_litres is not None and payload.unit_price_paise is not None:
            total = int(round(payload.quantity_litres * payload.unit_price_paise))
        else:
            raise AppError(422, "MISSING_COST", "Provide totalCostPaise or both quantityLitres and unitPricePaise")

    if total < 0:
        raise AppError(422, "INVALID_COST", "Expense amount cannot be negative")

    if payload.odometer_km is not None and payload.odometer_km > vehicle.odometer_km:
        vehicle.odometer_km = payload.odometer_km

    log = FuelLog(
        id=f"EXP-{uuid.uuid4().hex[:8].upper()}",
        vehicle_id=payload.vehicle_id,
        expense_category=payload.expense_category,
        entry_date=payload.entry_date,
        fuel_type=payload.fuel_type,
        quantity_litres=payload.quantity_litres,
        unit_price_paise=payload.unit_price_paise,
        total_cost_paise=total,
        odometer_km=payload.odometer_km,
        vendor=payload.vendor,
        notes=payload.notes,
        recorded_by_user_id=user.user_id,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


@router.get("/fleet-costs", response_model=list[FleetCostRow])
def get_fleet_costs(
    from_date: date | None = Query(default=None, alias="from"),
    to_date: date | None = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
):
    """Integration API for Atharv's owner dashboard."""
    fuel_q = db.query(FuelLog)
    maint_q = db.query(MaintenanceRecord)
    brk_q = db.query(VehicleBreakdown)

    if from_date:
        fuel_q = fuel_q.filter(FuelLog.entry_date >= from_date)
        maint_q = maint_q.filter(MaintenanceRecord.scheduled_date >= from_date)
        brk_q = brk_q.filter(VehicleBreakdown.reported_at >= datetime.combine(from_date, datetime.min.time()))
    if to_date:
        fuel_q = fuel_q.filter(FuelLog.entry_date <= to_date)
        maint_q = maint_q.filter(MaintenanceRecord.scheduled_date <= to_date)
        brk_q = brk_q.filter(VehicleBreakdown.reported_at <= datetime.combine(to_date, datetime.max.time()))

    by_vehicle: dict[str, dict[str, int]] = defaultdict(
        lambda: {"fuel": 0, "service": 0, "other": 0, "breakdowns": 0}
    )

    for log in fuel_q.all():
        if log.expense_category == "fuel":
            by_vehicle[log.vehicle_id]["fuel"] += log.total_cost_paise
        elif log.expense_category in ("repair", "maintenance"):
            by_vehicle[log.vehicle_id]["service"] += log.total_cost_paise
        else:
            by_vehicle[log.vehicle_id]["other"] += log.total_cost_paise

    for rec in maint_q.all():
        by_vehicle[rec.vehicle_id]["service"] += rec.cost_paise

    for brk in brk_q.all():
        by_vehicle[brk.vehicle_id]["breakdowns"] += 1

    rows = []
    for vid in sorted(by_vehicle.keys()):
        d = by_vehicle[vid]
        rows.append(
            FleetCostRow(
                vehicle_id=vid,
                fuel_paise=d["fuel"],
                service_paise=d["service"],
                other_paise=d["other"],
                total_paise=d["fuel"] + d["service"] + d["other"],
                breakdown_count=d["breakdowns"],
            )
        )
    return rows


@router.get("/fleet-costs/monthly")
def get_monthly_expenses(
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    months: dict[str, dict[str, int]] = defaultdict(lambda: {"fuelPaise": 0, "servicePaise": 0, "otherPaise": 0})
    for log in db.query(FuelLog).all():
        m = log.entry_date.strftime("%Y-%m")
        if log.expense_category == "fuel":
            months[m]["fuelPaise"] += log.total_cost_paise
        elif log.expense_category in ("repair", "maintenance"):
            months[m]["servicePaise"] += log.total_cost_paise
        else:
            months[m]["otherPaise"] += log.total_cost_paise
    for rec in db.query(MaintenanceRecord).all():
        m = rec.scheduled_date.strftime("%Y-%m")
        months[m]["servicePaise"] += rec.cost_paise
    return [{"month": m, **months[m]} for m in sorted(months.keys())]
