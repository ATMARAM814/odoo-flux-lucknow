"""Instructor Payroll, Rate History, Payouts, Allocations & Instructor Earnings APIs.

Reads real instructor & lesson data directly from the integrated Operations DB
(`ops_instructors`, `ops_lessons`) when available, falling back to the injected
PeerAdapter in standalone unit tests.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, Header, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .adapters import PeerAdapter, PeerAdapterError, get_peer_adapter
from .auth import UserContext, get_current_user, require_roles
from .db import get_db
from .errors import OfficeError
from .models import (
    InstructorLessonEarning,
    InstructorPayment,
    InstructorPaymentAllocation,
    InstructorRateHistory,
    PayrollAuditLog,
)
from .services import new_id, round_paise

IST = timezone(timedelta(hours=5, minutes=30))
payroll_router = APIRouter(prefix="/payroll", tags=["office:payroll"])


def _today_ist() -> date:
    return datetime.now(IST).date()


def _resolve_range(period: str, from_date: Optional[date], to_date: Optional[date]) -> tuple[date, date]:
    today = _today_ist()
    if period == "today":
        return today, today
    if period == "week":
        start = today - timedelta(days=today.weekday())
        return start, today
    if period == "custom" and from_date and to_date:
        return from_date, to_date
    if from_date and to_date:
        return from_date, to_date
    # Default: month to date (or full current month)
    return today.replace(day=1), today


def _masked_account_for(instructor_id: str) -> str:
    """Deterministic masked demo account identifier (never exposes full bank numbers)."""
    digits = "".join(ch for ch in instructor_id if ch.isdigit())
    suffix = (digits or "00").zfill(2)[-2:]
    return f"HDFC •••• ••{suffix}21"


def _razorpayx_configured() -> bool:
    return bool(
        os.getenv("RAZORPAYX_KEY_ID")
        and os.getenv("RAZORPAYX_KEY_SECRET")
        and os.getenv("RAZORPAYX_ACCOUNT_NUMBER")
    )


def _fetch_real_operations(
    peer: PeerAdapter,
    *,
    instructor_id: Optional[str] = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], str, Optional[str]]:
    """Load real instructors and ALL lessons from integrated Operations DB when available."""
    try:
        from app.core.database import SessionLocal as CoreSessionLocal
        from app.features.operations.models import Instructor as OpsInstructor, Lesson as OpsLesson

        with CoreSessionLocal() as core_db:
            ins_q = core_db.query(OpsInstructor)
            if instructor_id:
                ins_q = ins_q.filter(OpsInstructor.id == instructor_id)
            ins_rows = ins_q.order_by(OpsInstructor.id.asc()).all()
            if ins_rows:
                instructors = [
                    {
                        "id": ins.id,
                        "name": ins.name,
                        "phone": ins.phone,
                        "email": ins.email,
                        "hourlyRatePaise": int(ins.hourly_rate_paise or 0),
                        "status": ins.status,
                    }
                    for ins in ins_rows
                ]
                les_q = core_db.query(OpsLesson)
                if instructor_id:
                    les_q = les_q.filter(OpsLesson.instructor_id == instructor_id)
                les_rows = les_q.all()
                lessons = [
                    {
                        "id": l.id,
                        "instructorId": l.instructor_id,
                        "learnerId": l.learner_id,
                        "kind": l.kind,
                        "status": l.status,
                        "attendance": l.attendance,
                        "actualMinutes": int(l.actual_minutes or 0),
                        "start": l.scheduled_start.replace(tzinfo=timezone.utc).astimezone(IST).isoformat()
                        if l.scheduled_start
                        else "",
                    }
                    for l in les_rows
                ]
                return instructors, lessons, "live", None
    except Exception:
        pass

    # Fallback for standalone unit tests using MockPeerAdapter
    try:
        instructors = peer.get_instructors()
        if instructor_id:
            instructors = [i for i in instructors if str(i.get("id")) == instructor_id]
        lessons = peer.get_lessons(from_date=date(2020, 1, 1), to_date=_today_ist() + timedelta(days=365))
        if instructor_id:
            lessons = [l for l in lessons if str(l.get("instructorId")) == instructor_id]
        return instructors, lessons, peer.source_name, None
    except PeerAdapterError as exc:
        return [], [], peer.source_name, str(exc)


def _get_effective_rate_paise(
    db: Session,
    instructor_id: str,
    lesson_date: date,
    fallback_rate_paise: int,
    rate_history_by_ins: Optional[dict[str, list[InstructorRateHistory]]] = None,
) -> int:
    history = (
        rate_history_by_ins.get(instructor_id, [])
        if rate_history_by_ins is not None
        else db.execute(
            select(InstructorRateHistory)
            .where(InstructorRateHistory.instructor_id == instructor_id)
            .order_by(InstructorRateHistory.effective_date.desc(), InstructorRateHistory.created_at.desc())
        ).scalars().all()
    )
    for row in history:
        if row.effective_date <= lesson_date:
            return int(row.new_rate_paise)
    return int(fallback_rate_paise)


def _sync_earnings(
    db: Session,
    instructors: list[dict[str, Any]],
    lessons: list[dict[str, Any]],
) -> dict[str, int]:
    """Idempotently create InstructorLessonEarning rows for newly completed teaching lessons.

    NEVER modifies already finalized earning rows when hourly rates change.
    """
    inst_rates = {str(i["id"]): int(i.get("hourlyRatePaise", 20000)) for i in instructors}
    existing_ids = set(db.execute(select(InstructorLessonEarning.lesson_id)).scalars().all())
    all_hist = db.execute(
        select(InstructorRateHistory).order_by(
            InstructorRateHistory.effective_date.desc(),
            InstructorRateHistory.created_at.desc(),
        )
    ).scalars().all()
    hist_by_ins: dict[str, list[InstructorRateHistory]] = {}
    for h in all_hist:
        hist_by_ins.setdefault(h.instructor_id, []).append(h)

    created_count = 0
    excluded_by_ins: dict[str, int] = {}

    for l in lessons:
        lid = str(l.get("id") or "")
        iid = str(l.get("instructorId") or "")
        if not lid or not iid:
            continue
        status = str(l.get("status") or "").lower()
        kind = str(l.get("kind") or "").lower()
        attendance = str(l.get("attendance") or "present").lower()
        actual_min = int(l.get("actualMinutes") or 0)

        is_eligible = status == "completed" and kind != "rto" and attendance != "absent" and actual_min > 0
        if not is_eligible:
            excluded_by_ins[iid] = excluded_by_ins.get(iid, 0) + 1
            continue

        if lid in existing_ids:
            continue

        raw_start = str(l.get("start") or "")[:10]
        try:
            l_date = date.fromisoformat(raw_start)
        except ValueError:
            l_date = _today_ist()

        rate_paise = _get_effective_rate_paise(
            db, iid, l_date, inst_rates.get(iid, 20000), rate_history_by_ins=hist_by_ins
        )
        earnings_paise = round_paise(Decimal(actual_min) * Decimal(rate_paise) / Decimal(60))

        db.add(
            InstructorLessonEarning(
                id=new_id("ERN"),
                lesson_id=lid,
                instructor_id=iid,
                learner_id=str(l.get("learnerId")) if l.get("learnerId") else None,
                lesson_date=l_date,
                kind=kind,
                actual_minutes=actual_min,
                hourly_rate_paise_snapshot=rate_paise,
                earnings_paise=earnings_paise,
            )
        )
        existing_ids.add(lid)
        created_count += 1

    if created_count > 0:
        db.commit()
    return excluded_by_ins


def _notify_instructor(instructor_id: str, title: str, message: str, dedupe_key: str) -> None:
    try:
        from app.core.database import SessionLocal as CoreSessionLocal
        from app.core.models import User as CoreUser
        from app.features.support.models import Notification

        with CoreSessionLocal() as core_db:
            user = core_db.query(CoreUser).filter(CoreUser.instructor_id == instructor_id).first()
            recipient = user.id if user else f"U-{instructor_id}"
            existing = core_db.query(Notification).filter(Notification.dedupe_key == dedupe_key).first()
            if not existing:
                core_db.add(
                    Notification(
                        id=new_id("NTF"),
                        recipient_user_id=recipient,
                        notification_type="instructor_payout",
                        title=title,
                        message=message,
                        dedupe_key=dedupe_key,
                        is_read=False,
                        due_at=datetime.now(IST),
                    )
                )
                core_db.commit()
    except Exception:
        pass


def _audit(db: Session, instructor_id: str, action: str, actor: str, details: dict[str, Any]) -> None:
    db.add(
        PayrollAuditLog(
            id=new_id("AUD"),
            instructor_id=instructor_id,
            action=action,
            actor_user_id=actor,
            details_json=json.dumps(details, default=str),
        )
    )


def _payment_to_dict(p: InstructorPayment) -> dict[str, Any]:
    return {
        "id": p.id,
        "referenceNumber": p.reference_number,
        "instructorId": p.instructor_id,
        "amountPaise": p.amount_paise,
        "method": p.method,
        "mode": p.mode,
        "status": p.status,
        "providerPayoutId": p.provider_payout_id,
        "maskedAccount": p.masked_account,
        "paymentDate": p.payment_date.isoformat(),
        "paidBy": p.paid_by,
        "notes": p.notes,
        "failureReason": p.failure_reason,
        "createdAt": p.created_at.isoformat() if p.created_at else None,
    }


def _compute_instructor_balances(db: Session, instructor_id: str) -> dict[str, int]:
    total_earned = db.execute(
        select(func.coalesce(func.sum(InstructorLessonEarning.earnings_paise), 0)).where(
            InstructorLessonEarning.instructor_id == instructor_id
        )
    ).scalar_one()
    paid = db.execute(
        select(func.coalesce(func.sum(InstructorPayment.amount_paise), 0)).where(
            InstructorPayment.instructor_id == instructor_id,
            InstructorPayment.status == "paid",
        )
    ).scalar_one()
    processing = db.execute(
        select(func.coalesce(func.sum(InstructorPayment.amount_paise), 0)).where(
            InstructorPayment.instructor_id == instructor_id,
            InstructorPayment.status.in_(["pending", "processing"]),
        )
    ).scalar_one()
    pending = max(0, int(total_earned) - int(paid) - int(processing))
    return {
        "totalEarnedPaise": int(total_earned),
        "paidPaise": int(paid),
        "processingPaise": int(processing),
        "pendingPaise": int(pending),
    }


def _derive_payment_status(total: int, paid: int, processing: int, pending: int) -> str:
    if total <= 0:
        return "pending"
    if paid >= total:
        return "paid"
    if processing > 0 and pending == 0:
        return "processing"
    if paid > 0:
        return "partially_paid"
    if processing > 0:
        return "processing"
    return "pending"


class UpdateRateRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    new_rate_paise: int = Field(..., alias="newRatePaise")
    effective_date: Optional[date] = Field(default=None, alias="effectiveDate")
    notes: Optional[str] = None


class CreatePayoutRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    amount_paise: int = Field(..., alias="amountPaise")
    method: Literal["simulated_bank", "simulated_upi", "razorpayx_test"] = "simulated_bank"
    notes: Optional[str] = None


class UpdatePayoutStatusRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    status: Literal["pending", "processing", "paid", "failed", "reversed"]
    failure_reason: Optional[str] = Field(default=None, alias="failureReason")


@payroll_router.get("/summary")
def get_payroll_summary(
    period: str = Query(default="month"),
    from_date: Optional[date] = Query(default=None, alias="from"),
    to_date: Optional[date] = Query(default=None, alias="to"),
    q: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _user: UserContext = Depends(require_roles({"admin"})),
    peer: PeerAdapter = Depends(get_peer_adapter),
):
    start, end = _resolve_range(period, from_date, to_date)
    instructors, lessons, source, peer_error = _fetch_real_operations(peer)
    excluded_by_ins = _sync_earnings(db, instructors, lessons)

    # Filter to real staff & instructor accounts present in core_users
    try:
        from app.core.database import SessionLocal as CoreSessionLocal
        from app.core.models import User as CoreUser

        with CoreSessionLocal() as core_db:
            real_accounts = (
                core_db.query(CoreUser)
                .filter(CoreUser.role.in_(["instructor", "staff"]))
                .all()
            )
            linked_inst_ids = {
                u.instructor_id for u in real_accounts if u.role == "instructor" and u.instructor_id
            }
            staff_users = sorted([u for u in real_accounts if u.role == "staff"], key=lambda x: (x.id != "U-STAFF", x.id))
            staff_display_ids = {su.id: f"S{idx:02d}" for idx, su in enumerate(staff_users, start=1)}

        if linked_inst_ids or staff_users:
            instructors = [i for i in instructors if str(i["id"]) in linked_inst_ids]
            existing_ids = {str(i["id"]) for i in instructors}
            for su in staff_users:
                if su.id not in existing_ids:
                    latest_rate = db.execute(
                        select(InstructorRateHistory.new_rate_paise)
                        .where(InstructorRateHistory.instructor_id == su.id)
                        .order_by(
                            InstructorRateHistory.effective_date.desc(),
                            InstructorRateHistory.created_at.desc(),
                        )
                    ).scalars().first()
                    instructors.append(
                        {
                            "id": su.id,
                            "displayId": staff_display_ids[su.id],
                            "name": su.name,
                            "phone": None,
                            "email": su.email,
                            "hourlyRatePaise": int(latest_rate or 0),
                            "status": "active",
                        }
                    )
    except Exception:
        pass

    # Fetch period earnings & all-time payout balances in bulk
    period_earnings = db.execute(
        select(InstructorLessonEarning)
        .where(
            InstructorLessonEarning.lesson_date >= start,
            InstructorLessonEarning.lesson_date <= end,
        )
        .order_by(InstructorLessonEarning.lesson_date.desc())
    ).scalars().all()
    all_payments = db.execute(
        select(InstructorPayment).order_by(InstructorPayment.payment_date.desc(), InstructorPayment.created_at.desc())
    ).scalars().all()
    all_earnings_totals = dict(
        db.execute(
            select(
                InstructorLessonEarning.instructor_id,
                func.coalesce(func.sum(InstructorLessonEarning.earnings_paise), 0),
            ).group_by(InstructorLessonEarning.instructor_id)
        ).all()
    )

    earnings_by_ins: dict[str, list[InstructorLessonEarning]] = {}
    for e in period_earnings:
        earnings_by_ins.setdefault(e.instructor_id, []).append(e)

    payments_by_ins: dict[str, list[InstructorPayment]] = {}
    for p in all_payments:
        payments_by_ins.setdefault(p.instructor_id, []).append(p)

    rows = []
    grand_min = 0
    grand_lessons = 0
    grand_earnings = 0
    grand_paid = 0
    grand_processing = 0
    grand_pending = 0

    needle = (q or "").strip().lower()
    for ins in instructors:
        iid = str(ins["id"])
        name = str(ins.get("name") or iid)
        if needle and needle not in iid.lower() and needle not in name.lower():
            continue

        e_list = earnings_by_ins.get(iid, [])
        p_list = payments_by_ins.get(iid, [])
        mins = sum(e.actual_minutes for e in e_list)
        period_earned = sum(e.earnings_paise for e in e_list)
        all_time_earned = int(all_earnings_totals.get(iid, 0))
        paid = sum(p.amount_paise for p in p_list if p.status == "paid")
        processing = sum(p.amount_paise for p in p_list if p.status in ("pending", "processing"))
        pending = max(0, all_time_earned - paid - processing)
        pay_status = _derive_payment_status(all_time_earned, paid, processing, pending)

        grand_min += mins
        grand_lessons += len(e_list)
        grand_earnings += period_earned
        grand_paid += paid
        grand_processing += processing
        grand_pending += pending

        rows.append(
            {
                "instructorId": iid,
                "displayId": str(ins.get("displayId") or iid),
                "instructorName": name,
                "hourlyRatePaise": int(ins.get("hourlyRatePaise", 0)),
                "completedLessonCount": len(e_list),
                "excludedLessonCount": excluded_by_ins.get(iid, 0),
                "totalActualMinutes": mins,
                "totalHours": round(mins / 60.0, 2),
                "earningsPaise": period_earned,
                "allTimeEarningsPaise": all_time_earned,
                "paidAmountPaise": paid,
                "processingAmountPaise": processing,
                "pendingBalancePaise": pending,
                "paymentStatus": pay_status,
                "maskedAccount": _masked_account_for(iid),
                "lessons": [
                    {
                        "id": e.lesson_id,
                        "date": e.lesson_date.isoformat(),
                        "kind": e.kind,
                        "learnerId": e.learner_id,
                        "actualMinutes": e.actual_minutes,
                        "hourlyRatePaiseSnapshot": e.hourly_rate_paise_snapshot,
                        "earningsPaise": e.earnings_paise,
                    }
                    for e in e_list
                ],
                "payments": [_payment_to_dict(p) for p in p_list],
            }
        )

    return {
        "fromDate": start.isoformat(),
        "toDate": end.isoformat(),
        "peerSource": source,
        "peerError": peer_error,
        "payoutMode": "razorpayx_test" if _razorpayx_configured() else "simulated",
        "totalCompletedLessons": grand_lessons,
        "totalMinutes": grand_min,
        "totalHours": round(grand_min / 60.0, 2),
        "totalEarningsPaise": grand_earnings,
        "totalPaidPaise": grand_paid,
        "totalProcessingPaise": grand_processing,
        "totalPendingPaise": grand_pending,
        "instructors": rows,
    }


@payroll_router.get("/my-earnings")
def get_my_earnings(
    instructor_id: Optional[str] = Query(default=None, alias="instructorId"),
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
    peer: PeerAdapter = Depends(get_peer_adapter),
):
    if user.role == "instructor":
        if not user.instructor_id:
            raise OfficeError(403, "FORBIDDEN", "No instructor profile is linked to this account.")
        if instructor_id and instructor_id != user.instructor_id:
            raise OfficeError(403, "FORBIDDEN", "You can only view your own earnings and payments.")
        target_id = user.instructor_id
    elif user.is_office_staff:
        target_id = instructor_id or ""
        if not target_id:
            raise OfficeError(422, "MISSING_INSTRUCTOR_ID", "Provide instructorId.")
    else:
        raise OfficeError(403, "FORBIDDEN", "Not authorized to access instructor earnings.")

    instructors, lessons, source, peer_error = _fetch_real_operations(peer, instructor_id=target_id)
    _sync_earnings(db, instructors, lessons)

    ins = instructors[0] if instructors else {"id": target_id, "name": target_id, "hourlyRatePaise": 0}
    today = _today_ist()
    week_start = today - timedelta(days=today.weekday())
    month_start = today.replace(day=1)

    earnings = db.execute(
        select(InstructorLessonEarning)
        .where(InstructorLessonEarning.instructor_id == target_id)
        .order_by(InstructorLessonEarning.lesson_date.desc(), InstructorLessonEarning.created_at.desc())
    ).scalars().all()
    payments = db.execute(
        select(InstructorPayment)
        .where(InstructorPayment.instructor_id == target_id)
        .order_by(InstructorPayment.payment_date.desc(), InstructorPayment.created_at.desc())
    ).scalars().all()
    rate_hist = db.execute(
        select(InstructorRateHistory)
        .where(InstructorRateHistory.instructor_id == target_id)
        .order_by(InstructorRateHistory.effective_date.desc(), InstructorRateHistory.created_at.desc())
    ).scalars().all()

    total_min = sum(e.actual_minutes for e in earnings)
    total_earned = sum(e.earnings_paise for e in earnings)
    today_earned = sum(e.earnings_paise for e in earnings if e.lesson_date == today)
    week_earned = sum(e.earnings_paise for e in earnings if e.lesson_date >= week_start)
    month_earned = sum(e.earnings_paise for e in earnings if e.lesson_date >= month_start)
    paid = sum(p.amount_paise for p in payments if p.status == "paid")
    processing = sum(p.amount_paise for p in payments if p.status in ("pending", "processing"))
    pending = max(0, total_earned - paid - processing)

    return {
        "instructorId": target_id,
        "instructorName": ins.get("name", target_id),
        "currentHourlyRatePaise": int(ins.get("hourlyRatePaise", 0)),
        "peerSource": source,
        "peerError": peer_error,
        "todayEarningsPaise": today_earned,
        "weekEarningsPaise": week_earned,
        "monthEarningsPaise": month_earned,
        "completedLessonCount": len(earnings),
        "totalActualMinutes": total_min,
        "totalHours": round(total_min / 60.0, 2),
        "totalEarningsPaise": total_earned,
        "totalPaidPaise": paid,
        "processingPaise": processing,
        "pendingPaise": pending,
        "maskedAccount": _masked_account_for(target_id),
        "lessons": [
            {
                "id": e.lesson_id,
                "date": e.lesson_date.isoformat(),
                "kind": e.kind,
                "learnerId": e.learner_id,
                "actualMinutes": e.actual_minutes,
                "hourlyRatePaiseSnapshot": e.hourly_rate_paise_snapshot,
                "earningsPaise": e.earnings_paise,
            }
            for e in earnings
        ],
        "payments": [_payment_to_dict(p) for p in payments],
        "rateHistory": [
            {
                "id": r.id,
                "oldRatePaise": r.old_rate_paise,
                "newRatePaise": r.new_rate_paise,
                "effectiveDate": r.effective_date.isoformat(),
                "changedBy": r.changed_by,
                "notes": r.notes,
            }
            for r in rate_hist
        ],
    }


@payroll_router.put("/instructors/{instructor_id}/rate")
def update_instructor_hourly_rate(
    instructor_id: str,
    payload: UpdateRateRequest,
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin"})),
    peer: PeerAdapter = Depends(get_peer_adapter),
):
    if payload.new_rate_paise <= 0 or payload.new_rate_paise > 10_000_000:
        raise OfficeError(422, "INVALID_HOURLY_RATE", "Hourly rate must be between ₹1 and ₹1,00,000.")

    eff_date = payload.effective_date or _today_ist()
    old_rate = 0

    # First ensure existing completed lessons are locked with the OLD rate before updating
    instructors, lessons, _src, _err = _fetch_real_operations(peer, instructor_id=instructor_id)
    _sync_earnings(db, instructors, lessons)
    if instructors:
        old_rate = int(instructors[0].get("hourlyRatePaise", 0))

    # Update single authoritative source in Operations DB when available
    try:
        from app.core.database import SessionLocal as CoreSessionLocal
        from app.features.operations.models import Instructor as OpsInstructor

        with CoreSessionLocal() as core_db:
            ops_ins = core_db.get(OpsInstructor, instructor_id)
            if ops_ins:
                old_rate = int(ops_ins.hourly_rate_paise or old_rate)
                ops_ins.hourly_rate_paise = payload.new_rate_paise
                core_db.commit()
    except Exception:
        pass

    rec = InstructorRateHistory(
        id=new_id("RAT"),
        instructor_id=instructor_id,
        old_rate_paise=old_rate,
        new_rate_paise=payload.new_rate_paise,
        effective_date=eff_date,
        changed_by=user.user_id,
        notes=payload.notes,
    )
    db.add(rec)
    _audit(
        db,
        instructor_id,
        "rate_updated",
        user.user_id,
        {"oldRatePaise": old_rate, "newRatePaise": payload.new_rate_paise, "effectiveDate": eff_date.isoformat()},
    )
    db.commit()

    return {
        "ok": True,
        "instructorId": instructor_id,
        "oldRatePaise": old_rate,
        "newRatePaise": payload.new_rate_paise,
        "effectiveDate": eff_date.isoformat(),
    }


@payroll_router.post("/instructors/{instructor_id}/payout", status_code=201)
def create_instructor_payout(
    instructor_id: str,
    payload: CreatePayoutRequest,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin"})),
    peer: PeerAdapter = Depends(get_peer_adapter),
):
    if payload.amount_paise <= 0:
        raise OfficeError(422, "INVALID_PAYOUT_AMOUNT", "Payout amount must be greater than zero.")

    # Idempotency guard against double clicks / retries
    if idempotency_key:
        dup = db.execute(
            select(InstructorPayment).where(InstructorPayment.idempotency_key == idempotency_key)
        ).scalar_one_or_none()
        if dup:
            return {"payment": _payment_to_dict(dup), "duplicate": True}

    instructors, lessons, _src, _err = _fetch_real_operations(peer, instructor_id=instructor_id)
    _sync_earnings(db, instructors, lessons)

    balances = _compute_instructor_balances(db, instructor_id)
    if payload.amount_paise > balances["pendingPaise"]:
        raise OfficeError(
            409,
            "PAYOUT_EXCEEDS_PENDING",
            f"Requested payout exceeds pending balance of ₹{balances['pendingPaise'] / 100:.2f}.",
        )

    use_rzpx = payload.method == "razorpayx_test" and _razorpayx_configured()
    mode = "razorpayx_test" if use_rzpx else "simulated"
    method = payload.method if use_rzpx else (payload.method if payload.method.startswith("simulated") else "simulated_bank")
    status = "processing" if use_rzpx else "paid"
    pay_date = _today_ist()
    count = db.execute(select(func.count()).select_from(InstructorPayment)).scalar_one()
    ref_no = f"PAYOUT/{pay_date.strftime('%Y%m')}/{count + 1:04d}"

    payment = InstructorPayment(
        id=new_id("IPY"),
        reference_number=ref_no,
        instructor_id=instructor_id,
        amount_paise=payload.amount_paise,
        method=method,
        mode=mode,
        status=status,
        masked_account=_masked_account_for(instructor_id),
        payment_date=pay_date,
        paid_by=user.user_id,
        idempotency_key=idempotency_key,
        notes=payload.notes or (
            "RazorpayX Test Mode payout initiated" if use_rzpx else "Simulated payout (no real bank transfer)"
        ),
    )
    db.add(payment)
    db.flush()

    # Allocate payment against oldest unpaid earnings
    earnings = db.execute(
        select(InstructorLessonEarning)
        .where(InstructorLessonEarning.instructor_id == instructor_id)
        .order_by(InstructorLessonEarning.lesson_date.asc(), InstructorLessonEarning.created_at.asc())
    ).scalars().all()
    alloc_sums = dict(
        db.execute(
            select(
                InstructorPaymentAllocation.earning_id,
                func.coalesce(func.sum(InstructorPaymentAllocation.allocated_paise), 0),
            )
            .join(InstructorPayment, InstructorPayment.id == InstructorPaymentAllocation.payment_id)
            .where(InstructorPayment.status.in_(["paid", "processing", "pending"]))
            .group_by(InstructorPaymentAllocation.earning_id)
        ).all()
    )
    remaining_to_allocate = payload.amount_paise
    for e in earnings:
        if remaining_to_allocate <= 0:
            break
        already = int(alloc_sums.get(e.id, 0))
        open_amt = max(0, e.earnings_paise - already)
        if open_amt > 0:
            take = min(open_amt, remaining_to_allocate)
            db.add(
                InstructorPaymentAllocation(
                    id=new_id("ALC"),
                    payment_id=payment.id,
                    earning_id=e.id,
                    allocated_paise=take,
                )
            )
            remaining_to_allocate -= take

    _audit(
        db,
        instructor_id,
        "payout_paid" if status == "paid" else "payout_initiated",
        user.user_id,
        {"paymentId": payment.id, "ref": ref_no, "amountPaise": payload.amount_paise, "mode": mode, "status": status},
    )
    db.commit()
    db.refresh(payment)

    label = "[Simulated / Test Payout]" if mode == "simulated" else "[RazorpayX Test Mode]"
    _notify_instructor(
        instructor_id,
        f"{label} Payment {status.title()}: ₹{payload.amount_paise / 100:,.2f}",
        f"{label} Payout {ref_no} of ₹{payload.amount_paise / 100:,.2f} to {payment.masked_account} is {status}.",
        dedupe_key=f"ins-payout-{payment.id}-{status}",
    )

    return {"payment": _payment_to_dict(payment), "duplicate": False}


@payroll_router.patch("/payments/{payment_id}/status")
def update_payout_status(
    payment_id: str,
    payload: UpdatePayoutStatusRequest,
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin"})),
):
    payment = db.get(InstructorPayment, payment_id)
    if not payment:
        raise OfficeError(404, "PAYMENT_NOT_FOUND", f"Payment '{payment_id}' not found.")

    old_status = payment.status
    if old_status == "paid":
        raise OfficeError(
            409,
            "PAYOUT_ALREADY_PAID",
            "Completed payouts cannot be reversed or modified.",
        )
    payment.status = payload.status
    if payload.failure_reason is not None:
        payment.failure_reason = payload.failure_reason

    _audit(
        db,
        payment.instructor_id,
        f"payout_{payload.status}",
        user.user_id,
        {"paymentId": payment.id, "fromStatus": old_status, "toStatus": payload.status, "reason": payload.failure_reason},
    )
    db.commit()
    db.refresh(payment)

    label = "[Simulated / Test Payout]" if payment.mode == "simulated" else "[RazorpayX Test Mode]"
    _notify_instructor(
        payment.instructor_id,
        f"{label} Payout {payload.status.title()}",
        f"{label} Payout {payment.reference_number} (₹{payment.amount_paise / 100:,.2f}) status changed to {payload.status}.",
        dedupe_key=f"ins-payout-{payment.id}-{payload.status}",
    )
    return {"payment": _payment_to_dict(payment)}


@payroll_router.post("/webhooks/razorpayx")
async def razorpayx_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(default=None, alias="X-Razorpay-Signature"),
    db: Session = Depends(get_db),
):
    secret = (os.getenv("RAZORPAYX_WEBHOOK_SECRET") or "").strip()
    raw_body = await request.body()
    if secret:
        if not x_razorpay_signature:
            raise OfficeError(400, "MISSING_WEBHOOK_SIGNATURE", "Missing X-Razorpay-Signature header.")
        expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, x_razorpay_signature):
            raise OfficeError(400, "INVALID_WEBHOOK_SIGNATURE", "Webhook signature verification failed.")

    data = await request.json()
    event = str(data.get("event") or "")
    entity = (data.get("payload") or {}).get("payout", {}).get("entity") or {}
    payout_id = entity.get("id")
    if not payout_id:
        return {"ok": True, "ignored": True}

    payment = db.execute(
        select(InstructorPayment).where(InstructorPayment.provider_payout_id == payout_id)
    ).scalar_one_or_none()
    if not payment:
        return {"ok": True, "ignored": True}

    status_map = {
        "payout.processed": "paid",
        "payout.failed": "failed",
        "payout.reversed": "reversed",
    }
    new_status = status_map.get(event)
    if new_status and payment.status != new_status:
        payment.status = new_status
        _audit(db, payment.instructor_id, f"payout_{new_status}", "RAZORPAYX_WEBHOOK", {"payoutId": payout_id, "event": event})
        db.commit()
    return {"ok": True, "status": payment.status}


class PayrollRazorpayOrderRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    amount_paise: int = Field(..., alias="amountPaise")
    notes: Optional[str] = None


class PayrollRazorpayVerifyRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    razorpay_order_id: str = Field(..., alias="razorpayOrderId")
    razorpay_payment_id: str = Field(..., alias="razorpayPaymentId")
    razorpay_signature: str = Field(..., alias="razorpaySignature")


def _allocate_payment(db: Session, payment: InstructorPayment) -> None:
    earnings = db.execute(
        select(InstructorLessonEarning)
        .where(InstructorLessonEarning.instructor_id == payment.instructor_id)
        .order_by(InstructorLessonEarning.lesson_date.asc(), InstructorLessonEarning.created_at.asc())
    ).scalars().all()
    alloc_sums = dict(
        db.execute(
            select(
                InstructorPaymentAllocation.earning_id,
                func.coalesce(func.sum(InstructorPaymentAllocation.allocated_paise), 0),
            )
            .join(InstructorPayment, InstructorPayment.id == InstructorPaymentAllocation.payment_id)
            .where(InstructorPayment.status.in_(["paid", "processing", "pending"]))
            .group_by(InstructorPaymentAllocation.earning_id)
        ).all()
    )
    remaining = payment.amount_paise
    for e in earnings:
        if remaining <= 0:
            break
        open_amt = max(0, e.earnings_paise - int(alloc_sums.get(e.id, 0)))
        if open_amt > 0:
            take = min(open_amt, remaining)
            db.add(
                InstructorPaymentAllocation(
                    id=new_id("ALC"),
                    payment_id=payment.id,
                    earning_id=e.id,
                    allocated_paise=take,
                )
            )
            remaining -= take


@payroll_router.post("/instructors/{instructor_id}/razorpay/create-order")
def create_payroll_razorpay_order(
    instructor_id: str,
    payload: PayrollRazorpayOrderRequest,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin"})),
    peer: PeerAdapter = Depends(get_peer_adapter),
):
    """Create a real Razorpay Test Mode order for an instructor payout demo checkout."""
    from .razorpay_router import _get_razorpay_client

    if payload.amount_paise < 100:
        raise OfficeError(422, "AMOUNT_TOO_SMALL", "Minimum Razorpay amount is ₹1.00 (100 paise).")

    client, key_id, mode = _get_razorpay_client()
    instructors, lessons, _src, _err = _fetch_real_operations(peer, instructor_id=instructor_id)
    _sync_earnings(db, instructors, lessons)
    ins_name = instructors[0].get("name", instructor_id) if instructors else instructor_id

    if idempotency_key:
        existing = db.execute(
            select(InstructorPayment).where(InstructorPayment.idempotency_key == idempotency_key)
        ).scalar_one_or_none()
        if existing and existing.provider_payout_id:
            return {
                "keyId": key_id,
                "orderId": existing.provider_payout_id,
                "amountPaise": existing.amount_paise,
                "currency": "INR",
                "mode": existing.mode,
                "paymentId": existing.id,
                "referenceNumber": existing.reference_number,
                "instructorId": instructor_id,
                "instructorName": ins_name,
                "maskedAccount": existing.masked_account,
                "businessName": "FirstGear Driving School",
            }

    balances = _compute_instructor_balances(db, instructor_id)
    if payload.amount_paise > balances["pendingPaise"]:
        raise OfficeError(
            409,
            "PAYOUT_EXCEEDS_PENDING",
            f"Requested payout exceeds pending balance of ₹{balances['pendingPaise'] / 100:.2f}.",
        )

    pay_date = _today_ist()
    count = db.execute(select(func.count()).select_from(InstructorPayment)).scalar_one()
    ref_no = f"PAYOUT/{pay_date.strftime('%Y%m')}/{count + 1:04d}"

    try:
        rzp_order = client.order.create(
            {
                "amount": payload.amount_paise,
                "currency": "INR",
                "receipt": ref_no,
                "payment_capture": 1,
                "notes": {
                    "type": "instructor_payout",
                    "instructor_id": instructor_id,
                    "reference": ref_no,
                    "mode": mode,
                },
            }
        )
    except Exception as exc:
        raise OfficeError(502, "RAZORPAY_ORDER_FAILED", f"Could not create Razorpay order: {exc}") from exc

    payment = InstructorPayment(
        id=new_id("IPY"),
        reference_number=ref_no,
        instructor_id=instructor_id,
        amount_paise=payload.amount_paise,
        method="razorpay_test",
        mode="razorpay_test",
        status="processing",
        provider_payout_id=rzp_order["id"],
        masked_account=_masked_account_for(instructor_id),
        payment_date=pay_date,
        paid_by=user.user_id,
        idempotency_key=idempotency_key,
        notes=payload.notes or f"Razorpay Test Mode checkout order {rzp_order['id']}",
    )
    db.add(payment)
    _audit(
        db,
        instructor_id,
        "payout_initiated",
        user.user_id,
        {"paymentId": payment.id, "ref": ref_no, "orderId": rzp_order["id"], "amountPaise": payload.amount_paise},
    )
    db.commit()

    return {
        "keyId": key_id,
        "orderId": rzp_order["id"],
        "amountPaise": payload.amount_paise,
        "currency": "INR",
        "mode": mode,
        "paymentId": payment.id,
        "referenceNumber": ref_no,
        "instructorId": instructor_id,
        "instructorName": ins_name,
        "maskedAccount": payment.masked_account,
        "businessName": "FirstGear Driving School",
    }


@payroll_router.post("/instructors/razorpay/verify")
def verify_payroll_razorpay_payment(
    payload: PayrollRazorpayVerifyRequest,
    db: Session = Depends(get_db),
    user: UserContext = Depends(require_roles({"admin"})),
):
    """Verify Razorpay signature and live capture status for an instructor payout."""
    from .razorpay_router import _get_razorpay_client

    payment = db.execute(
        select(InstructorPayment).where(InstructorPayment.provider_payout_id == payload.razorpay_order_id)
    ).scalar_one_or_none()
    if not payment:
        raise OfficeError(404, "PAYMENT_NOT_FOUND", "Instructor payout order record not found.")

    if payment.status == "paid":
        return {"status": "paid", "duplicate": True, "payment": _payment_to_dict(payment)}

    client, _key_id, _mode = _get_razorpay_client()
    try:
        client.utility.verify_payment_signature(
            {
                "razorpay_order_id": payload.razorpay_order_id,
                "razorpay_payment_id": payload.razorpay_payment_id,
                "razorpay_signature": payload.razorpay_signature,
            }
        )
    except Exception:
        payment.status = "failed"
        payment.failure_reason = "Signature verification failed."
        _audit(db, payment.instructor_id, "payout_failed", user.user_id, {"paymentId": payment.id, "reason": "bad_signature"})
        db.commit()
        raise OfficeError(400, "INVALID_PAYMENT_SIGNATURE", "Payment signature verification failed.")

    try:
        rzp_payment = client.payment.fetch(payload.razorpay_payment_id)
    except Exception as exc:
        raise OfficeError(502, "RAZORPAY_FETCH_FAILED", f"Unable to verify payment with Razorpay: {exc}") from exc

    if rzp_payment.get("order_id") != payload.razorpay_order_id:
        raise OfficeError(400, "ORDER_ID_MISMATCH", "Payment does not match the expected order.")
    if int(rzp_payment.get("amount", 0)) != payment.amount_paise or rzp_payment.get("currency") != "INR":
        raise OfficeError(400, "AMOUNT_MISMATCH", "Payment amount or currency does not match.")

    provider_status = str(rzp_payment.get("status") or "").lower()
    if provider_status != "captured":
        if provider_status == "failed":
            payment.status = "failed"
            payment.failure_reason = f"Provider status: {provider_status}"
            db.commit()
        return {
            "status": provider_status,
            "message": f"Razorpay payment status is '{provider_status}'. Not marked as paid yet.",
            "payment": _payment_to_dict(payment),
        }

    payment.status = "paid"
    payment.notes = f"Razorpay Test Mode · Payment {payload.razorpay_payment_id} · Order {payload.razorpay_order_id}"
    _allocate_payment(db, payment)
    _audit(
        db,
        payment.instructor_id,
        "payout_paid",
        user.user_id,
        {"paymentId": payment.id, "rzpPaymentId": payload.razorpay_payment_id, "amountPaise": payment.amount_paise},
    )
    db.commit()
    db.refresh(payment)

    _notify_instructor(
        payment.instructor_id,
        f"[Razorpay Test Mode] Payout Confirmed: ₹{payment.amount_paise / 100:,.2f}",
        f"[Razorpay Test Mode] Payout {payment.reference_number} of ₹{payment.amount_paise / 100:,.2f} (Ref: {payload.razorpay_payment_id}) is confirmed.",
        dedupe_key=f"ins-payout-{payment.id}-paid",
    )
    return {"status": "paid", "duplicate": False, "payment": _payment_to_dict(payment)}
