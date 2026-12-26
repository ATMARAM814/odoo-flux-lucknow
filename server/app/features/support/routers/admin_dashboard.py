import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")

from app.core.auth_router import normalize_and_validate_email
from app.core.database import get_db
from app.core.errors import AppError
from app.core.models import User
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, hash_password, require_roles
from app.features.support.models import (
    DrivingTestAttempt,
    FuelLog,
    LicenceCase,
    MaintenanceRecord,
    Notification,
    SupportSetting,
    Vehicle,
    VehicleBreakdown,
    VehicleDocument,
)

router = APIRouter(prefix="/admin", tags=["support:admin-dashboard"])


class AdminUserCreate(CamelModel):
    name: str
    email: str
    password: str
    role: str
    phone: str | None = None
    instructor_id: str | None = None
    learner_id: str | None = None


class AdminUserUpdate(CamelModel):
    name: str | None = None
    role: str | None = None
    phone: str | None = None


class AdminSettingsUpdate(CamelModel):
    settings: dict[str, str]


ALLOWED_ROLES = {"admin", "staff", "instructor", "learner", "parent"}


def _safe_rows(db: Session, sql: str) -> list[dict]:
    """Query peer tables safely inside the same shared Supabase PostgreSQL database."""
    try:
        res = db.execute(text(sql))
        return [dict(r._mapping) for r in res]
    except Exception:
        db.rollback()
        return []


@router.get("/overview")
def get_admin_overview(
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin")),
):
    today = datetime.now(IST).date()

    # --- Support tables (real Supabase rows) ---
    vehicles = db.query(Vehicle).order_by(Vehicle.id).all()
    docs = db.query(VehicleDocument).all()
    maint_recs = db.query(MaintenanceRecord).all()
    fuel_logs = db.query(FuelLog).all()
    breakdowns = db.query(VehicleBreakdown).order_by(VehicleBreakdown.reported_at.desc()).all()
    licences = db.query(LicenceCase).all()
    attempts = db.query(DrivingTestAttempt).all()
    settings_rows = db.query(SupportSetting).all()

    # --- Shared peer tables in the SAME Supabase DB ---
    learners = _safe_rows(
        db,
        "SELECT l.id, l.name, l.phone, l.document_status, l.created_at "
        "FROM office_learners l "
        "INNER JOIN core_users u ON u.learner_id = l.id AND u.role = 'learner'",
    )
    enrollments = _safe_rows(db, "SELECT id, learner_id, course_code, course_name_snapshot, price_paise_snapshot, status, created_at FROM office_enrollments")
    invoices = _safe_rows(db, "SELECT id, learner_id, total_paise, paid_paise, due_paise, status, created_at FROM office_invoices")
    payments = _safe_rows(db, "SELECT id, amount_paise, method, received_at FROM office_payments ORDER BY received_at DESC")
    instructors = _safe_rows(
        db,
        "SELECT i.id, i.name, i.status, i.hourly_rate_paise "
        "FROM ops_instructors i "
        "INNER JOIN core_users u ON u.instructor_id = i.id AND u.role = 'instructor' "
        "ORDER BY i.id",
    )
    lessons = _safe_rows(db, "SELECT id, learner_id, vehicle_id, instructor_id, kind, status, actual_minutes, scheduled_start FROM ops_lessons")
    assign_history = _safe_rows(db, "SELECT id, lesson_id, reason, created_at FROM ops_lesson_assignment_history ORDER BY created_at DESC LIMIT 15")
    enq_events = _safe_rows(db, "SELECT id, enquiry_id, event_type, summary, created_at FROM office_enquiry_events ORDER BY created_at DESC LIMIT 15")

    # 1. Financial metrics (integer paise)
    total_billed = sum(int(i.get("total_paise") or 0) for i in invoices)
    total_collected = sum(int(i.get("paid_paise") or 0) for i in invoices)
    total_outstanding = sum(int(i.get("due_paise") or 0) for i in invoices)
    total_fuel = sum(f.total_cost_paise for f in fuel_logs if f.expense_category == "fuel")
    total_maint_cost = sum(m.cost_paise for m in maint_recs) + sum(
        f.total_cost_paise for f in fuel_logs if f.expense_category in ("repair", "maintenance")
    )
    total_other_cost = sum(
        f.total_cost_paise for f in fuel_logs if f.expense_category not in ("fuel", "repair", "maintenance")
    )
    total_expenses = total_fuel + total_maint_cost + total_other_cost

    # Monthly income vs expenses
    monthly_map: dict[str, dict[str, int]] = defaultdict(lambda: {"incomePaise": 0, "expensePaise": 0})
    for p in payments:
        dt = str(p.get("received_at") or "")[:7]
        if len(dt) == 7:
            monthly_map[dt]["incomePaise"] += int(p.get("amount_paise") or 0)
    for f in fuel_logs:
        m = f.entry_date.strftime("%Y-%m")
        monthly_map[m]["expensePaise"] += f.total_cost_paise
    for mrec in maint_recs:
        m = mrec.scheduled_date.strftime("%Y-%m")
        monthly_map[m]["expensePaise"] += mrec.cost_paise
    monthly_trend = [{"month": k, **monthly_map[k]} for k in sorted(monthly_map.keys())]

    # Admissions by month
    adm_map: dict[str, int] = defaultdict(int)
    for l in learners:
        dt = str(l.get("created_at") or "")[:7]
        if len(dt) == 7:
            adm_map[dt] += 1
    admissions_trend = [{"month": k, "count": adm_map[k]} for k in sorted(adm_map.keys())]

    # Course-wise revenue
    course_rev: dict[str, dict] = defaultdict(lambda: {"course": "", "enrollments": 0, "revenuePaise": 0})
    for e in enrollments:
        code = e.get("course_code") or "OTHER"
        course_rev[code]["course"] = e.get("course_name_snapshot") or code
        course_rev[code]["enrollments"] += 1
        course_rev[code]["revenuePaise"] += int(e.get("price_paise_snapshot") or 0)

    # Outstanding fees list
    learner_names = {l["id"]: l.get("name", l["id"]) for l in learners}
    outstanding_fees = [
        {
            "invoiceId": i["id"],
            "learnerId": i["learner_id"],
            "learnerName": learner_names.get(i["learner_id"], i["learner_id"]),
            "totalPaise": int(i.get("total_paise") or 0),
            "paidPaise": int(i.get("paid_paise") or 0),
            "duePaise": int(i.get("due_paise") or 0),
            "status": i.get("status", "unpaid"),
        }
        for i in invoices
        if int(i.get("due_paise") or 0) > 0
    ]

    # Lesson completion & pass rate
    completed_lessons = sum(1 for l in lessons if l.get("status") == "completed")
    total_lessons = len(lessons)
    completion_rate = round((completed_lessons / total_lessons) * 100, 1) if total_lessons else 0.0

    first_attempts = [a for a in attempts if a.attempt_no == 1 and a.result in ("passed", "failed")]
    first_passes = sum(1 for a in first_attempts if a.result == "passed")
    pass_rate = round((first_passes / len(first_attempts)) * 100, 1) if first_attempts else 0.0

    # Vehicle utilisation
    veh_lessons = defaultdict(int)
    for l in lessons:
        if l.get("vehicle_id"):
            veh_lessons[l["vehicle_id"]] += 1
    veh_fuel = defaultdict(int)
    veh_brk_cost = defaultdict(int)
    for f in fuel_logs:
        if f.expense_category == "fuel":
            veh_fuel[f.vehicle_id] += f.total_cost_paise
        elif f.expense_category == "repair":
            veh_brk_cost[f.vehicle_id] += f.total_cost_paise
    veh_maint = defaultdict(int)
    for m in maint_recs:
        if m.maintenance_type == "repair":
            veh_brk_cost[m.vehicle_id] += m.cost_paise
        else:
            veh_maint[m.vehicle_id] += m.cost_paise
    veh_brk = defaultdict(int)
    for b in breakdowns:
        veh_brk[b.vehicle_id] += 1

    vehicle_utilisation = [
        {
            "id": v.id,
            "name": f"{v.manufacturer} {v.model}",
            "type": v.vehicle_type,
            "status": v.status,
            "lessonCount": veh_lessons[v.id],
            "fuelPaise": veh_fuel[v.id],
            "maintenancePaise": veh_maint[v.id],
            "breakdowns": veh_brk[v.id],
            "breakdownCostPaise": veh_brk_cost[v.id],
        }
        for v in vehicles
    ]
    used_vehicles = sum(1 for v in vehicles if veh_lessons[v.id] > 0 or v.status == "in_use")
    vehicle_util_pct = round((used_vehicles / len(vehicles)) * 100, 1) if vehicles else 0.0

    # Instructor performance (only instructors with real login accounts in core_users)
    active_inst_account_ids = {
        u.instructor_id
        for u in db.query(User).filter(User.role == "instructor", User.instructor_id.is_not(None)).all()
    }
    inst_stats: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "completed": 0, "minutes": 0})
    for l in lessons:
        iid = l.get("instructor_id")
        if iid:
            inst_stats[iid]["total"] += 1
            if l.get("status") == "completed":
                inst_stats[iid]["completed"] += 1
                inst_stats[iid]["minutes"] += int(l.get("actual_minutes") or 45)
    instructor_performance = [
        {
            "id": i["id"],
            "name": i["name"],
            "status": i.get("status", "active"),
            "hourlyRatePaise": int(i.get("hourly_rate_paise") or 0),
            "totalLessons": inst_stats[i["id"]]["total"],
            "completedLessons": inst_stats[i["id"]]["completed"],
            "taughtHours": round(inst_stats[i["id"]]["minutes"] / 60, 1),
            "estimatedPayPaise": int(round((inst_stats[i["id"]]["minutes"] / 60) * int(i.get("hourly_rate_paise") or 0))),
        }
        for i in instructors
        if i["id"] in active_inst_account_ids
    ]
    active_insts = sum(1 for i in instructors if inst_stats[i["id"]]["total"] > 0)
    inst_util_pct = round((active_insts / len(instructors)) * 100, 1) if instructors else 0.0

    # 2. School-wide Alerts
    maint_due = [
        {"id": v.id, "label": f"{v.id} · {v.manufacturer} {v.model}", "dueDate": v.next_service_date.isoformat()}
        for v in vehicles
        if v.next_service_date and v.next_service_date <= today + timedelta(days=14)
    ]
    unavailable_vehicles = [
        {"id": v.id, "label": f"{v.id} · {v.manufacturer} {v.model}", "status": v.status}
        for v in vehicles
        if v.status in ("under_maintenance", "breakdown", "inactive")
    ]
    expiring_docs = [
        {
            "id": d.id,
            "vehicleId": d.vehicle_id,
            "title": d.title,
            "expiryDate": d.expiry_date.isoformat(),
            "expired": d.expiry_date < today,
        }
        for d in docs
        if d.expiry_date and d.expiry_date <= today + timedelta(days=30)
    ]
    pending_licences = [
        {"learnerId": c.learner_id, "stage": c.stage, "llNumber": c.ll_number}
        for c in licences
        if c.stage != "permanent_licence_issued"
    ]
    unresolved_breakdowns = [
        {
            "id": b.id,
            "vehicleId": b.vehicle_id,
            "location": b.location,
            "severity": b.severity,
            "reportedBy": b.reported_by_name,
            "reportedAt": b.reported_at.isoformat(),
            "repairStatus": b.repair_status,
        }
        for b in breakdowns
        if b.repair_status in ("reported", "in_repair")
    ]

    # 5. Unified Audit Trail
    audit_events = []
    for b in breakdowns[:8]:
        audit_events.append({
            "source": "Breakdown",
            "message": f"{b.vehicle_id} breakdown at {b.location} reported by {b.reported_by_name} ({b.repair_status})",
            "at": b.reported_at.isoformat(),
        })
    for m in maint_recs[:8]:
        audit_events.append({
            "source": "Maintenance",
            "message": f"{m.vehicle_id}: {m.title} ({m.status})",
            "at": m.created_at.isoformat() if m.created_at else m.scheduled_date.isoformat(),
        })
    for h in assign_history[:8]:
        audit_events.append({
            "source": "Operations",
            "message": f"Lesson {h.get('lesson_id')}: {h.get('reason') or 'Updated'}",
            "at": str(h.get("created_at") or ""),
        })
    for e in enq_events[:8]:
        audit_events.append({
            "source": "Office",
            "message": f"Enquiry {e.get('enquiry_id')}: {e.get('summary') or e.get('event_type')}",
            "at": str(e.get("created_at") or ""),
        })
    audit_events.sort(key=lambda x: x["at"], reverse=True)

    return {
        "kpis": {
            "totalLearners": len(learners),
            "activeEnrollments": sum(1 for e in enrollments if e.get("status") == "active"),
            "totalBilledPaise": total_billed,
            "totalCollectedPaise": total_collected,
            "totalOutstandingPaise": total_outstanding,
            "totalExpensesPaise": total_expenses,
            "totalFuelPaise": total_fuel,
            "totalMaintenancePaise": total_maint_cost,
            "lessonCompletionRate": completion_rate,
            "completedLessons": completed_lessons,
            "totalLessons": total_lessons,
            "firstAttemptPassRate": pass_rate,
            "firstAttemptCount": len(first_attempts),
            "vehicleUtilisationPct": vehicle_util_pct,
            "instructorUtilisationPct": inst_util_pct,
            "totalVehicles": len(vehicles),
            "totalInstructors": len(instructors),
        },
        "trends": {
            "monthlyFinancials": monthly_trend,
            "admissions": admissions_trend,
            "courseRevenue": list(course_rev.values()),
        },
        "alerts": {
            "maintenanceDue": maint_due,
            "unavailableVehicles": unavailable_vehicles,
            "expiringDocs": expiring_docs,
            "pendingLicences": pending_licences,
            "unresolvedBreakdowns": unresolved_breakdowns,
            "unreadNotifications": db.query(Notification).filter(
                Notification.is_read == False,  # noqa: E712
                Notification.is_cancelled == False,  # noqa: E712
            ).count(),
        },
        "reports": {
            "outstandingFees": outstanding_fees,
            "vehicleUtilisation": vehicle_utilisation,
            "instructorPerformance": instructor_performance,
        },
        "settings": [
            {"key": s.key, "value": s.value, "description": s.description}
            for s in settings_rows
        ],
        "auditLogs": audit_events[:25],
    }


STAFF_ROLES = {"admin", "staff", "instructor"}
USER_ROLES = {"learner", "parent"}


# --- Section 3: Separate Staff & User Management (real Supabase core_users CRUD) ---
@router.get("/users")
def list_admin_users(
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin")),
):
    users = db.query(User).order_by(User.role, User.name).all()
    learners = _safe_rows(db, "SELECT id, name FROM office_learners")
    learner_names = {l["id"]: (l.get("name") or l["id"]) for l in learners}
    parent_links = _safe_rows(db, "SELECT parent_user_id, learner_id, parent_name, relation FROM office_parent_links")

    user_by_id = {u.id: u for u in users}
    learners_by_parent: dict[str, list[dict]] = defaultdict(list)
    parents_by_learner: dict[str, list[dict]] = defaultdict(list)

    seen_pl: set[tuple[str, str]] = set()
    for pl in parent_links:
        pid = pl.get("parent_user_id")
        lid = pl.get("learner_id")
        if not pid or not lid or (pid, lid) in seen_pl:
            continue
        seen_pl.add((pid, lid))
        pu = user_by_id.get(pid)
        pname = (pu.name if pu else None) or pl.get("parent_name") or pid
        learners_by_parent[pid].append({
            "learnerId": lid,
            "name": learner_names.get(lid, lid),
            "relation": pl.get("relation"),
        })
        parents_by_learner[lid].append({
            "parentId": pid,
            "name": pname,
            "email": pu.email if pu else None,
            "relation": pl.get("relation"),
        })

    # Also include linked_learner_ids directly from core_users for any parent rows
    for u in users:
        if u.role == "parent" and u.linked_learner_list:
            for lid in u.linked_learner_list:
                if (u.id, lid) in seen_pl:
                    continue
                seen_pl.add((u.id, lid))
                learners_by_parent[u.id].append({
                    "learnerId": lid,
                    "name": learner_names.get(lid, lid),
                    "relation": None,
                })
                parents_by_learner[lid].append({
                    "parentId": u.id,
                    "name": u.name,
                    "email": u.email,
                    "relation": None,
                })

    return [
        {
            "id": u.id,
            "email": u.email,
            "name": u.name,
            "role": u.role,
            "phone": u.phone,
            "learnerId": u.learner_id,
            "instructorId": u.instructor_id,
            "linkedLearners": learners_by_parent.get(u.id, []) if u.role == "parent" else [],
            "linkedParents": parents_by_learner.get(u.learner_id, []) if (u.role == "learner" and u.learner_id) else [],
            "createdAt": u.created_at.isoformat() if u.created_at else None,
        }
        for u in users
    ]


@router.post("/users", status_code=201)
def create_admin_user(
    payload: AdminUserCreate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin")),
):
    email = normalize_and_validate_email(payload.email)
    role = payload.role.strip().lower()
    if len(payload.name.strip()) < 2:
        raise AppError(422, "INVALID_NAME", "Full name must be at least 2 characters.")
    if role not in STAFF_ROLES:
        raise AppError(422, "INVALID_ROLE", "Admin can create only Staff roles: admin, staff, instructor. Students & Parents sign up on the Login page.")
    if len(payload.password) < 6:
        raise AppError(422, "WEAK_PASSWORD", "Password must be at least 6 characters.")
    if db.query(User).filter(User.email == email).first():
        raise AppError(409, "EMAIL_EXISTS", f"Account '{email}' already exists.")

    u = User(
        id=f"U-{uuid.uuid4().hex[:8].upper()}",
        email=email,
        name=payload.name.strip(),
        role=role,
        password_hash=hash_password(payload.password),
        phone=payload.phone.strip() if payload.phone else None,
        learner_id=None,
        instructor_id=payload.instructor_id,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return {"id": u.id, "email": u.email, "name": u.name, "role": u.role, "phone": u.phone}


@router.patch("/users/{user_id}")
def update_admin_user(
    user_id: str,
    payload: AdminUserUpdate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin")),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise AppError(404, "USER_NOT_FOUND", f"User '{user_id}' not found")
    if payload.role is not None:
        if u.role == "admin" or u.id == _user.user_id:
            raise AppError(403, "CANNOT_MODIFY_ADMIN", "Admin account roles cannot be changed.")
        if u.role in USER_ROLES:
            raise AppError(403, "ROLE_LOCKED", "Student and Parent user roles cannot be changed.")
        r = payload.role.strip().lower()
        if r not in {"staff", "instructor"}:
            raise AppError(422, "INVALID_ROLE", "Staff roles can only be changed between staff and instructor.")
        u.role = r
    if payload.name is not None:
        u.name = payload.name.strip()
    if payload.phone is not None:
        u.phone = payload.phone.strip() or None
    db.commit()
    db.refresh(u)
    return {"id": u.id, "email": u.email, "name": u.name, "role": u.role, "phone": u.phone}


@router.delete("/users/{user_id}", status_code=204)
def delete_admin_user(
    user_id: str,
    db: Session = Depends(get_db),
    current: CurrentUser = Depends(require_roles("admin")),
):
    if user_id == current.user_id:
        raise AppError(409, "CANNOT_DELETE_SELF", "You cannot delete your own active admin account")
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise AppError(404, "USER_NOT_FOUND", f"User '{user_id}' not found")
    db.delete(u)
    db.commit()
    return None


@router.patch("/settings")
def update_school_settings(
    payload: AdminSettingsUpdate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin")),
):
    for key, val in payload.settings.items():
        row = db.query(SupportSetting).filter(SupportSetting.key == key).first()
        if row:
            row.value = str(val)
        else:
            db.add(SupportSetting(key=key, value=str(val), description="Updated from Admin Dashboard"))
    db.commit()
    return {"updated": len(payload.settings)}


def _safe_scalar(db: Session, sql: str, params: dict | None = None, default=0):
    try:
        val = db.execute(text(sql), params or {}).scalar()
        return default if val is None else val
    except Exception:
        db.rollback()
        return default


def _resolve_ist_range(period: str, from_str: str | None, to_str: str | None) -> tuple[date, date]:
    today = datetime.now(IST).date()
    p = (period or "month").lower()
    if p == "today":
        return today, today
    if p == "week":
        return today - timedelta(days=today.weekday()), today
    if p == "custom" and from_str and to_str:
        try:
            f = date.fromisoformat(from_str)
            t = date.fromisoformat(to_str)
            if f > t:
                f, t = t, f
            return f, t
        except ValueError:
            pass
    # Default: This Month (Asia/Kolkata)
    return today.replace(day=1), today


@router.get("/owner-summary")
def get_owner_summary(
    period: str = Query(default="month"),
    from_date: str | None = Query(default=None, alias="from"),
    to_date: str | None = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin")),
):
    """Single aggregated summary API for the simplified Owner Dashboard (Asia/Kolkata)."""
    start_d, end_d = _resolve_ist_range(period, from_date, to_date)
    today_ist = datetime.now(IST).date()
    start_ts = f"{start_d.isoformat()} 00:00:00+05:30"
    end_ts = f"{end_d.isoformat()} 23:59:59+05:30"
    today_start = f"{today_ist.isoformat()} 00:00:00+05:30"
    today_end = f"{today_ist.isoformat()} 23:59:59+05:30"
    p_range = {"start": start_ts, "end": end_ts, "d_start": start_d, "d_end": end_d}

    # --- 1. Period financial KPIs (integer paise, govt pass-through excluded from revenue) ---
    # School revenue collected = payments attributed to non-govt share of their invoice
    pay_rows = _safe_rows_params(
        db,
        """
        SELECT p.amount_paise, p.received_at, p.method,
               COALESCE(i.total_paise, 0) AS inv_total,
               COALESCE(i.govt_fee_paise, 0) AS inv_govt
        FROM office_payments p
        LEFT JOIN office_invoices i ON i.id = p.invoice_id
        WHERE p.received_at >= :start AND p.received_at <= :end
          AND (i.status IS NULL OR i.status != 'void')
        """,
        p_range,
    )
    revenue_collected = 0
    test_mode_collected = 0
    trend_map: dict[str, dict[str, int]] = defaultdict(lambda: {"revenuePaise": 0, "expensePaise": 0})

    for pr in pay_rows:
        amt = int(pr.get("amount_paise") or 0)
        inv_total = int(pr.get("inv_total") or 0)
        inv_govt = int(pr.get("inv_govt") or 0)
        if inv_total > 0 and inv_govt > 0:
            school_amt = int(round(amt * max(0, inv_total - inv_govt) / inv_total))
        else:
            school_amt = amt
        revenue_collected += school_amt
        if str(pr.get("method") or "").lower() == "razorpay":
            test_mode_collected += school_amt
        bucket = str(pr.get("received_at") or "")[:10]
        if len(bucket) == 10:
            trend_map[bucket]["revenuePaise"] += school_amt

    school_billed = int(
        _safe_scalar(
            db,
            """
            SELECT COALESCE(SUM(total_paise - govt_fee_paise), 0)
            FROM office_invoices
            WHERE status != 'void' AND issue_date >= :d_start AND issue_date <= :d_end
            """,
            p_range,
            0,
        )
    )

    # Operating expenses paid in period: fuel + maintenance + paid instructor payroll
    fuel_rows = _safe_rows_params(
        db,
        """
        SELECT entry_date, COALESCE(total_cost_paise, 0) AS cost
        FROM support_fuel_logs
        WHERE entry_date >= :d_start AND entry_date <= :d_end
        """,
        p_range,
    )
    maint_rows = _safe_rows_params(
        db,
        """
        SELECT scheduled_date, COALESCE(cost_paise, 0) AS cost
        FROM support_maintenance_records
        WHERE scheduled_date >= :d_start AND scheduled_date <= :d_end
        """,
        p_range,
    )
    payroll_rows = _safe_rows_params(
        db,
        """
        SELECT paid_at, created_at, COALESCE(amount_paise, 0) AS cost
        FROM office_payroll_payments
        WHERE status = 'paid'
          AND COALESCE(paid_at, created_at) >= :start
          AND COALESCE(paid_at, created_at) <= :end
        """,
        p_range,
    )
    expenses_paid = 0
    for fr in fuel_rows:
        c = int(fr.get("cost") or 0)
        expenses_paid += c
        bucket = str(fr.get("entry_date") or "")[:10]
        if len(bucket) == 10:
            trend_map[bucket]["expensePaise"] += c
    for mr in maint_rows:
        c = int(mr.get("cost") or 0)
        expenses_paid += c
        bucket = str(mr.get("scheduled_date") or "")[:10]
        if len(bucket) == 10:
            trend_map[bucket]["expensePaise"] += c
    for pr in payroll_rows:
        c = int(pr.get("cost") or 0)
        expenses_paid += c
        bucket = str(pr.get("paid_at") or pr.get("created_at") or "")[:10]
        if len(bucket) == 10:
            trend_map[bucket]["expensePaise"] += c

    net_cash_balance = revenue_collected - expenses_paid

    # --- 2. Current snapshot KPIs ---
    outstanding_fees = int(
        _safe_scalar(
            db,
            "SELECT COALESCE(SUM(due_paise), 0) FROM office_invoices WHERE status IN ('unpaid', 'partial') AND due_paise > 0",
        )
    )
    unpaid_learners = int(
        _safe_scalar(
            db,
            "SELECT COUNT(DISTINCT learner_id) FROM office_invoices WHERE status IN ('unpaid', 'partial') AND due_paise > 0",
        )
    )
    active_students = int(
        _safe_scalar(
            db,
            "SELECT COUNT(DISTINCT learner_id) FROM office_enrollments WHERE status = 'active'",
        )
    )
    new_enrollments = int(
        _safe_scalar(
            db,
            "SELECT COUNT(*) FROM office_enrollments WHERE enrolled_on >= :d_start AND enrolled_on <= :d_end",
            p_range,
        )
    )

    # --- 3. Revenue by Course (period, excl. govt fees) ---
    course_rows = _safe_rows_params(
        db,
        """
        SELECT COALESCE(e.course_code, 'OTHER') AS course_code,
               COALESCE(e.course_name_snapshot, 'Other') AS course_name,
               COALESCE(SUM(i.total_paise - i.govt_fee_paise), 0) AS amount_paise
        FROM office_invoices i
        LEFT JOIN office_enrollments e ON e.id = i.enrollment_id
        WHERE i.status != 'void' AND i.issue_date >= :d_start AND i.issue_date <= :d_end
        GROUP BY COALESCE(e.course_code, 'OTHER'), COALESCE(e.course_name_snapshot, 'Other')
        ORDER BY amount_paise DESC
        """,
        p_range,
    )
    revenue_by_course = [
        {
            "courseCode": r["course_code"],
            "courseName": r["course_name"],
            "amountPaise": int(r["amount_paise"] or 0),
        }
        for r in course_rows
    ]

    # --- 4. Today's Operations (live IST snapshot) ---
    todays_scheduled = int(
        _safe_scalar(
            db,
            "SELECT COUNT(*) FROM ops_lessons WHERE scheduled_start >= :s AND scheduled_start <= :e AND status != 'cancelled'",
            {"s": today_start, "e": today_end},
        )
    )
    todays_completed = int(
        _safe_scalar(
            db,
            "SELECT COUNT(*) FROM ops_lessons WHERE scheduled_start >= :s AND scheduled_start <= :e AND status = 'completed'",
            {"s": today_start, "e": today_end},
        )
    )
    available_vehicles = int(
        _safe_scalar(db, "SELECT COUNT(*) FROM support_vehicles WHERE status = 'available'")
    )
    available_instructors = int(
        _safe_scalar(
            db,
            "SELECT COUNT(*) FROM ops_instructors i "
            "INNER JOIN core_users u ON u.instructor_id = i.id AND u.role = 'instructor' "
            "WHERE i.status IN ('active', 'available')",
        )
    )

    # --- 5. Requires Attention alerts ---
    vehicles_maint = int(
        _safe_scalar(db, "SELECT COUNT(*) FROM support_vehicles WHERE status IN ('maintenance', 'in_service', 'under_maintenance')")
    )
    active_breakdowns = int(
        _safe_scalar(db, "SELECT COUNT(*) FROM support_vehicle_breakdowns WHERE repair_status != 'repaired'")
    )
    expiring_soon_date = today_ist + timedelta(days=30)
    ll_expiring = int(
        _safe_scalar(
            db,
            """
            SELECT COUNT(*) FROM support_licence_cases
            WHERE ll_recorded_expiry_date IS NOT NULL
              AND ll_recorded_expiry_date >= :today
              AND ll_recorded_expiry_date <= :soon
              AND stage != 'permanent_issued'
            """,
            {"today": today_ist, "soon": expiring_soon_date},
        )
    )
    total_earned = int(
        _safe_scalar(db, "SELECT COALESCE(SUM(earnings_paise), 0) FROM office_payroll_lesson_earnings")
    )
    total_allocated = int(
        _safe_scalar(db, "SELECT COALESCE(SUM(allocated_paise), 0) FROM office_payroll_allocations")
    )
    pending_payroll = max(0, total_earned - total_allocated)

    alerts = [
        {
            "key": "overdue_fees",
            "title": "Students with Overdue Fees",
            "count": unpaid_learners,
            "detail": f"₹{outstanding_fees / 100:,.0f} outstanding across {unpaid_learners} learner(s)",
            "severity": "high" if unpaid_learners > 0 else "ok",
            "href": "/admin/reports",
        },
        {
            "key": "maintenance",
            "title": "Vehicles Requiring Maintenance",
            "count": vehicles_maint,
            "detail": f"{vehicles_maint} vehicle(s) currently in service/maintenance",
            "severity": "medium" if vehicles_maint > 0 else "ok",
            "href": "/admin/alerts",
        },
        {
            "key": "breakdowns",
            "title": "Active Breakdowns",
            "count": active_breakdowns,
            "detail": f"{active_breakdowns} unresolved breakdown report(s)",
            "severity": "high" if active_breakdowns > 0 else "ok",
            "href": "/admin/alerts",
        },
        {
            "key": "ll_expiry",
            "title": "Learner's Licences Nearing Expiry",
            "count": ll_expiring,
            "detail": f"{ll_expiring} LL(s) expiring within 30 days",
            "severity": "medium" if ll_expiring > 0 else "ok",
            "href": "/support/licences",
        },
        {
            "key": "pending_payroll",
            "title": "Pending Instructor Payments",
            "count": 1 if pending_payroll > 0 else 0,
            "detail": f"₹{pending_payroll / 100:,.0f} awaiting payout" if pending_payroll > 0 else "All settled",
            "severity": "medium" if pending_payroll > 0 else "ok",
            "href": "/office/payroll",
        },
    ]

    trend = [
        {"date": k, "revenuePaise": v["revenuePaise"], "expensePaise": v["expensePaise"]}
        for k, v in sorted(trend_map.items())
    ]

    return {
        "period": period,
        "fromDate": start_d.isoformat(),
        "toDate": end_d.isoformat(),
        "timezone": "Asia/Kolkata",
        "kpis": {
            "totalRevenueCollectedPaise": revenue_collected,
            "testModeRevenuePaise": test_mode_collected,
            "schoolBilledPaise": school_billed,
            "totalOperatingExpensesPaidPaise": expenses_paid,
            "netOperatingCashBalancePaise": net_cash_balance,
            "outstandingStudentFeesPaise": outstanding_fees,
            "unpaidLearnersCount": unpaid_learners,
            "activeStudentsCount": active_students,
            "newEnrollmentsCount": new_enrollments,
        },
        "charts": {
            "revenueVsExpenses": trend,
            "revenueByCourse": revenue_by_course,
        },
        "todaysOperations": {
            "date": today_ist.isoformat(),
            "scheduledLessons": todays_scheduled,
            "completedLessons": todays_completed,
            "availableVehicles": available_vehicles,
            "availableInstructors": available_instructors,
        },
        "alerts": [a for a in alerts if a["count"] > 0],
    }


def _safe_rows_params(db: Session, sql: str, params: dict) -> list[dict]:
    try:
        res = db.execute(text(sql), params)
        return [dict(r._mapping) for r in res]
    except Exception:
        db.rollback()
        return []
