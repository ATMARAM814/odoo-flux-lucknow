import uuid
from datetime import date, datetime, timedelta
from typing import Literal

from dateutil.relativedelta import relativedelta
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, can_access_learner, get_current_user, require_roles
from app.features.support.adapters.provider import get_office_adapter, get_operations_adapter
from app.features.support.models import DrivingTestAttempt, LicenceCase
from app.features.support.services.alerts_helper import IST, upsert_notification

router = APIRouter(tags=["support:licences"])

LicenceStage = Literal[
    "documents_pending",
    "documents_collected",
    "ll_application",
    "ll_test_scheduled",
    "ll_issued",
    "waiting_period",
    "eligible_for_test",
    "driving_test_scheduled",
    "driving_test_passed",
    "driving_test_failed",
    "permanent_licence_issued",
]


def compute_ll_dates(ll_issue_date: date | None, recorded_expiry: date | None) -> tuple[date | None, date | None, str]:
    """
    Brief rules using calendar dates:
    - Earliest driving test = issue date + 30 days
    - Expiry = recorded expiry when available, else issue date + 6 calendar months
    """
    if not ll_issue_date:
        return None, recorded_expiry, "no_ll"
    eligible_date = ll_issue_date + timedelta(days=30)
    effective_expiry = recorded_expiry or (ll_issue_date + relativedelta(months=6))
    today = date.today()
    if today > effective_expiry:
        state = "expired"
    elif (effective_expiry - today).days <= 30:
        state = "expiring_soon"
    elif today < eligible_date:
        state = "waiting_period"
    else:
        state = "eligible"
    return eligible_date, effective_expiry, state


class LicenceCaseCreate(CamelModel):
    learner_id: str
    stage: LicenceStage = "documents_pending"
    is_existing_ll_holder: bool = False
    ll_number: str | None = None
    ll_issue_date: date | None = None
    ll_recorded_expiry_date: date | None = None
    ll_test_date: date | None = None
    rto_reference: str | None = None
    permanent_licence_number: str | None = None
    permanent_issue_date: date | None = None
    notes: str | None = None


class LicenceCaseUpdate(CamelModel):
    stage: LicenceStage | None = None
    is_existing_ll_holder: bool | None = None
    ll_number: str | None = None
    ll_issue_date: date | None = None
    ll_recorded_expiry_date: date | None = None
    ll_test_date: date | None = None
    rto_reference: str | None = None
    permanent_licence_number: str | None = None
    permanent_issue_date: date | None = None
    notes: str | None = None


def _serialize_case(db: Session, c: LicenceCase) -> dict:
    office = get_office_adapter()
    ops = get_operations_adapter()
    learner = office.get_learner(c.learner_id) or {}
    balance = office.get_outstanding_balance(c.learner_id)
    practised = c.practised_vehicle_id or ops.get_practised_vehicle(c.learner_id)
    eligible_date, effective_expiry, eligibility_state = compute_ll_dates(
        c.ll_issue_date, c.ll_recorded_expiry_date
    )
    attempts = (
        db.query(DrivingTestAttempt)
        .filter(DrivingTestAttempt.learner_id == c.learner_id)
        .order_by(DrivingTestAttempt.attempt_no.asc())
        .all()
    )
    return {
        "id": c.id,
        "learnerId": c.learner_id,
        "learnerName": learner.get("name", c.learner_id),
        "documentStatus": learner.get("documentStatus", "unknown"),
        "documents": learner.get("documents", []),
        "pendingBalancePaise": balance.get("pendingBalancePaise", 0),
        "stage": c.stage,
        "isExistingLlHolder": c.is_existing_ll_holder,
        "llNumber": c.ll_number,
        "llIssueDate": c.ll_issue_date.isoformat() if c.ll_issue_date else None,
        "llRecordedExpiryDate": c.ll_recorded_expiry_date.isoformat() if c.ll_recorded_expiry_date else None,
        "earliestTestDate": eligible_date.isoformat() if eligible_date else None,
        "effectiveExpiryDate": effective_expiry.isoformat() if effective_expiry else None,
        "eligibilityState": eligibility_state,
        "llTestDate": c.ll_test_date.isoformat() if c.ll_test_date else None,
        "rtoReference": c.rto_reference,
        "practisedVehicleId": practised,
        "nextTestDate": c.next_test_date.isoformat() if c.next_test_date else None,
        "permanentLicenceNumber": c.permanent_licence_number,
        "permanentIssueDate": c.permanent_issue_date.isoformat() if c.permanent_issue_date else None,
        "attemptCount": len(attempts),
        "notes": c.notes,
    }


def _sync_ll_expiry_reminders(db: Session, c: LicenceCase) -> None:
    _, effective_expiry, state = compute_ll_dates(c.ll_issue_date, c.ll_recorded_expiry_date)
    if not effective_expiry:
        return
    if state in ("expired", "expiring_soon"):
        days_left = (effective_expiry - date.today()).days
        label = "EXPIRED" if days_left < 0 else f"expires in {days_left} days"
        upsert_notification(
            db,
            dedupe_key=f"ll-expiry:{c.learner_id}:{effective_expiry.isoformat()}",
            notification_type="licence_expiry",
            title=f"Learner's Licence {label} ({c.learner_id})",
            message=f"LL {c.ll_number or ''} {label} on {effective_expiry.isoformat()}. Schedule RTO test or renew promptly.",
            learner_id=c.learner_id,
            recipient_role="staff",
            source_id=c.id,
            due_at=datetime.now(IST),
        )


@router.get("/licences")
def list_licence_cases(
    stage: str | None = Query(default=None),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    q = db.query(LicenceCase)
    if stage:
        q = q.filter(LicenceCase.stage == stage)
    cases = q.order_by(LicenceCase.learner_id).all()
    if user.role in ("learner", "parent"):
        cases = [c for c in cases if can_access_learner(user, c.learner_id)]
    return [_serialize_case(db, c) for c in cases]


@router.get("/licences/{learner_id}")
def get_licence_case(
    learner_id: str,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    if not can_access_learner(user, learner_id):
        raise AppError(403, "FORBIDDEN", "You do not have permission to view this licence record")
    c = db.query(LicenceCase).filter(LicenceCase.learner_id == learner_id).first()
    if not c:
        raise AppError(404, "LICENCE_CASE_NOT_FOUND", f"No licence case found for '{learner_id}'")
    return _serialize_case(db, c)


@router.post("/licences", status_code=201)
def create_licence_case(
    payload: LicenceCaseCreate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    if db.query(LicenceCase).filter(LicenceCase.learner_id == payload.learner_id).first():
        raise AppError(409, "LICENCE_CASE_EXISTS", f"Licence case for '{payload.learner_id}' already exists")

    c = LicenceCase(
        id=f"LIC-{uuid.uuid4().hex[:8].upper()}",
        learner_id=payload.learner_id,
        stage=payload.stage,
        is_existing_ll_holder=payload.is_existing_ll_holder,
        ll_number=payload.ll_number,
        ll_issue_date=payload.ll_issue_date,
        ll_recorded_expiry_date=payload.ll_recorded_expiry_date,
        ll_test_date=payload.ll_test_date,
        rto_reference=payload.rto_reference,
        permanent_licence_number=payload.permanent_licence_number,
        permanent_issue_date=payload.permanent_issue_date,
        notes=payload.notes,
    )
    db.add(c)
    db.flush()
    _sync_ll_expiry_reminders(db, c)
    db.commit()
    db.refresh(c)
    return _serialize_case(db, c)


@router.patch("/licences/{learner_id}")
def update_licence_case(
    learner_id: str,
    payload: LicenceCaseUpdate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    c = db.query(LicenceCase).filter(LicenceCase.learner_id == learner_id).first()
    if not c:
        raise AppError(404, "LICENCE_CASE_NOT_FOUND", f"No licence case found for '{learner_id}'")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(c, k, v)
    db.flush()
    _sync_ll_expiry_reminders(db, c)
    db.commit()
    db.refresh(c)
    return _serialize_case(db, c)
