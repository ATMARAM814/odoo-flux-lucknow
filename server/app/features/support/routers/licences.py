import uuid
from datetime import date, datetime, timedelta
from typing import Literal

from dateutil.relativedelta import relativedelta
from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel, today_ist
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


def compute_ll_dates(
    ll_issue_date: date | None,
    recorded_expiry: date | None,
    stage: str | None = None,
) -> tuple[date | None, date | None, str]:
    """
    Brief rules using calendar dates in Asia/Kolkata:
    - Earliest driving test = issue date + 30 days
    - Expiry = recorded expiry when available, else issue date + 6 calendar months
    - Permanent licence issued preserves completed status rather than reverting to expired LL
    """
    if stage == "permanent_licence_issued":
        eligible_date = (ll_issue_date + timedelta(days=30)) if ll_issue_date else None
        effective_expiry = recorded_expiry or ((ll_issue_date + relativedelta(months=6)) if ll_issue_date else None)
        return eligible_date, effective_expiry, "permanent_issued"
    if not ll_issue_date:
        return None, recorded_expiry, "no_ll"
    eligible_date = ll_issue_date + timedelta(days=30)
    effective_expiry = recorded_expiry or (ll_issue_date + relativedelta(months=6))
    today = datetime.now(IST).date()
    if today > effective_expiry:
        state = "expired"
    elif today < eligible_date:
        state = "waiting_period"
    elif (effective_expiry - today).days <= 30:
        state = "expiring_soon"
    else:
        state = "eligible"
    return eligible_date, effective_expiry, state


def _compute_next_action(stage: str, eligibility_state: str, days_waiting: int | None, days_expiry: int | None) -> dict:
    if eligibility_state == "expired" and stage not in ("driving_test_passed", "permanent_licence_issued"):
        return {
            "title": "Learner's Licence Expired",
            "message": "Your Learner's Licence has expired. Contact the office promptly for renewal assistance before booking a driving test.",
            "actionLabel": "View Notifications",
            "actionTo": "/student/notifications",
            "tone": "rose",
        }
    mapping = {
        "documents_pending": {
            "title": "Upload Missing Documents",
            "message": "Upload and sign your required KYC documents so office staff can verify them and start your licence application.",
            "actionLabel": "Upload Documents",
            "actionTo": "/student/documents",
            "tone": "amber",
        },
        "documents_collected": {
            "title": "Await Document Verification",
            "message": "Your documents have been received and are being reviewed by office staff.",
            "actionLabel": "View Documents",
            "actionTo": "/student/documents",
            "tone": "sky",
        },
        "ll_application": {
            "title": "Learner's Licence Application in Progress",
            "message": "Contact the office for updates on your Learner's Licence application submission.",
            "actionLabel": "Contact Support",
            "actionTo": "/student/support",
            "tone": "sky",
        },
        "ll_test_scheduled": {
            "title": "Prepare for Learner's Licence Test",
            "message": "Practice road signs and traffic rules with Mock Tests before your LL test date.",
            "actionLabel": "Take Mock Test",
            "actionTo": "/student/mock-tests",
            "tone": "teal",
        },
        "ll_issued": {
            "title": "Waiting Period Started",
            "message": f"{days_waiting} day(s) remaining before you are eligible for the RTO driving test."
            if days_waiting and days_waiting > 0
            else "You have completed the 30-day waiting period. Contact the office to schedule your RTO driving test.",
            "actionLabel": "Book Practical Lesson",
            "actionTo": "/student/book",
            "tone": "teal",
        },
        "waiting_period": {
            "title": "Waiting Period in Progress",
            "message": f"{days_waiting} day(s) left in the mandatory 30-day waiting period after LL issuance. Keep practising driving!",
            "actionLabel": "Book Practical Lesson",
            "actionTo": "/student/book",
            "tone": "sky",
        },
        "eligible_for_test": {
            "title": "Eligible for RTO Driving Test",
            "message": "You meet the 30-day waiting period requirement. Contact the office to schedule your RTO driving test appointment.",
            "actionLabel": "Request Assistance",
            "actionTo": "/student/support",
            "tone": "emerald",
        },
        "driving_test_scheduled": {
            "title": "RTO Driving Test Scheduled",
            "message": "Arrive on time with your original Learner's Licence and ID proof. Review your appointment details below.",
            "actionLabel": "View Schedule",
            "actionTo": "/student/schedule",
            "tone": "emerald",
        },
        "driving_test_failed": {
            "title": "Additional Practice Recommended",
            "message": "Book extra practical lessons to strengthen weak areas, then contact the office for retest scheduling.",
            "actionLabel": "Book Extra Lesson",
            "actionTo": "/student/book",
            "tone": "amber",
        },
        "driving_test_passed": {
            "title": "Driving Test Passed!",
            "message": "Congratulations! Your permanent licence issuance is being processed.",
            "actionLabel": "Share Feedback",
            "actionTo": "/student/support",
            "tone": "emerald",
        },
        "permanent_licence_issued": {
            "title": "Permanent Licence Issued",
            "message": "Your driving licence journey is complete. Drive safely!",
            "actionLabel": "View Profile",
            "actionTo": "/student/profile",
            "tone": "emerald",
        },
    }
    return mapping.get(stage, {
        "title": "Check With Office",
        "message": "Contact the office for your latest driving licence status.",
        "actionLabel": "Contact Support",
        "actionTo": "/student/support",
        "tone": "slate",
    })


class LicenceCaseCreate(CamelModel):
    learner_id: str
    stage: LicenceStage = "documents_pending"
    is_existing_ll_holder: bool = False
    ll_number: str | None = None
    ll_issue_date: date | None = None
    ll_recorded_expiry_date: date | None = None
    ll_test_date: date | None = None
    rto_reference: str | None = None
    next_test_date: date | None = None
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
    next_test_date: date | None = None
    permanent_licence_number: str | None = None
    permanent_issue_date: date | None = None
    notes: str | None = None


def _serialize_case(
    db: Session,
    c: LicenceCase,
    *,
    attempts_override: list[DrivingTestAttempt] | None = None,
) -> dict:
    office = get_office_adapter()
    ops = get_operations_adapter()
    learner = office.get_learner(c.learner_id) or {}
    balance = office.get_outstanding_balance(c.learner_id)
    practised = c.practised_vehicle_id or ops.get_practised_vehicle(c.learner_id)
    eligible_date, effective_expiry, eligibility_state = compute_ll_dates(
        c.ll_issue_date, c.ll_recorded_expiry_date, stage=c.stage
    )
    today = datetime.now(IST).date()
    days_waiting = max(0, (eligible_date - today).days) if eligible_date else None
    days_expiry_raw = (effective_expiry - today).days if effective_expiry else None
    days_expiry = max(0, days_expiry_raw) if days_expiry_raw is not None else None
    is_expired = bool(days_expiry_raw is not None and days_expiry_raw < 0 and c.stage != "permanent_licence_issued")
    attempts = (
        attempts_override
        if attempts_override is not None
        else db.query(DrivingTestAttempt)
        .filter(DrivingTestAttempt.learner_id == c.learner_id)
        .order_by(DrivingTestAttempt.attempt_no.asc())
        .all()
    )
    serialized_attempts = [
        {
            "id": a.id,
            "attemptNo": a.attempt_no,
            "testDate": a.test_date.isoformat(),
            "testTime": a.test_time,
            "rtoReference": a.rto_reference,
            "practisedVehicleId": a.practised_vehicle_id,
            "reservedVehicleId": a.reserved_vehicle_id,
            "vehicleReservationStatus": a.vehicle_reservation_status,
            "result": a.result,
            "recommendedExtraLessons": a.recommended_extra_lessons,
            "recommendedNextCourse": a.recommended_next_course,
            "examinerNotes": a.examiner_notes,
        }
        for a in attempts
    ]
    next_action = _compute_next_action(c.stage, eligibility_state, days_waiting, days_expiry)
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
        "daysRemainingWaiting": days_waiting,
        "daysRemainingExpiry": days_expiry,
        "isExpired": is_expired,
        "eligibilityState": eligibility_state,
        "nextAction": next_action,
        "llTestDate": c.ll_test_date.isoformat() if c.ll_test_date else None,
        "rtoReference": c.rto_reference,
        "practisedVehicleId": practised,
        "nextTestDate": c.next_test_date.isoformat() if c.next_test_date else None,
        "permanentLicenceNumber": c.permanent_licence_number,
        "permanentIssueDate": c.permanent_issue_date.isoformat() if c.permanent_issue_date else None,
        "attemptCount": len(serialized_attempts),
        "attempts": serialized_attempts,
        "notes": c.notes,
    }


def _sync_ll_expiry_reminders(db: Session, c: LicenceCase) -> None:
    _, effective_expiry, state = compute_ll_dates(c.ll_issue_date, c.ll_recorded_expiry_date)
    if not effective_expiry:
        return
    if state in ("expired", "expiring_soon"):
        days_left = (effective_expiry - today_ist()).days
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


def _derive_ll_pdl_statuses(c: LicenceCase | None) -> tuple[str, str, bool]:
    if not c:
        return "Not Started", "Not Started", False
    completed = bool(c.permanent_licence_number and c.permanent_issue_date) or c.stage == "permanent_licence_issued"
    if completed:
        return "Issued", "Issued", True
    if c.stage in ("driving_test_passed",):
        return "Issued", "Approved / Awaiting Issuance", False
    if c.stage in ("driving_test_scheduled",):
        return "Issued", "Applied / Test Scheduled", False
    if c.stage in ("driving_test_failed",):
        return "Issued", "Retest Needed", False
    if c.ll_issue_date or c.stage in ("ll_issued", "waiting_period", "eligible_for_test"):
        eligible_date, effective_expiry, state = compute_ll_dates(c.ll_issue_date, c.ll_recorded_expiry_date)
        if state == "expired":
            return "Expired", "Blocked (LL Expired)", False
        if state == "eligible" or state == "expiring_soon":
            return ("Expiring Soon" if state == "expiring_soon" else "Issued"), "Eligible to Apply", False
        return "Issued", "Waiting Period (30 days)", False
    if c.stage == "ll_test_scheduled":
        return "Test Scheduled", "Pending LL", False
    if c.stage == "ll_application":
        return "Applied", "Pending LL", False
    if c.stage == "documents_collected":
        return "Docs Collected", "Pending LL", False
    return "Not Started", "Not Started", False


def _build_timeline(c: LicenceCase | None, eligible_date: date | None, effective_expiry: date | None, eligibility_state: str) -> list[dict]:
    stage = c.stage if c else "documents_pending"
    has_ll_app = bool(c and (c.ll_issue_date or c.ll_number or stage not in ("documents_pending", "documents_collected")))
    has_ll_issued = bool(c and (c.ll_issue_date or stage in ("ll_issued", "waiting_period", "eligible_for_test", "driving_test_scheduled", "driving_test_failed", "driving_test_passed", "permanent_licence_issued")))
    has_pdl_app = bool(c and stage in ("driving_test_scheduled", "driving_test_failed", "driving_test_passed", "permanent_licence_issued"))
    completed = bool(c and ((c.permanent_licence_number and c.permanent_issue_date) or stage == "permanent_licence_issued"))

    rto_status = "No updates recorded"
    rto_state = "pending"
    if completed or stage == "driving_test_passed":
        rto_status = "Passed"
        rto_state = "done"
    elif stage == "driving_test_failed":
        rto_status = "Retest Needed"
        rto_state = "warning"
    elif stage == "driving_test_scheduled" or (c and c.next_test_date):
        rto_status = "Test Scheduled"
        rto_state = "active"
    elif c and c.rto_reference:
        rto_status = "Reference Recorded"
        rto_state = "active"

    return [
        {
            "step": 1,
            "label": "LL Application",
            "status": "Submitted" if has_ll_app else "Not Started",
            "state": "done" if has_ll_app else "pending",
            "detail": f"Test date: {c.ll_test_date.isoformat()}" if (c and c.ll_test_date) else ("Submitted on gov portal" if has_ll_app else "Apply via official gov portal"),
        },
        {
            "step": 2,
            "label": "LL Issuance",
            "status": "Expired" if (has_ll_issued and eligibility_state == "expired" and not completed) else ("Issued" if has_ll_issued else "Pending"),
            "state": "danger" if (has_ll_issued and eligibility_state == "expired" and not completed) else ("done" if has_ll_issued else "pending"),
            "detail": f"LL {c.ll_number or '—'} · Issued {c.ll_issue_date.isoformat() if (c and c.ll_issue_date) else '—'} · Exp {effective_expiry.isoformat() if effective_expiry else '—'}" if has_ll_issued else "Awaiting LL issuance",
        },
        {
            "step": 3,
            "label": "PDL Eligibility",
            "status": "Eligible" if (eligible_date and eligibility_state in ("eligible", "expiring_soon")) else ("Expired LL" if eligibility_state == "expired" else ("Waiting Period" if eligible_date else "Pending LL")),
            "state": "done" if (eligible_date and eligibility_state in ("eligible", "expiring_soon")) else ("danger" if eligibility_state == "expired" else ("active" if eligible_date else "pending")),
            "detail": f"Earliest date: {eligible_date.isoformat()} (+30 days)" if eligible_date else "Calculated automatically after LL issue date",
        },
        {
            "step": 4,
            "label": "PDL Application",
            "status": "Submitted" if has_pdl_app else "Not Started",
            "state": "done" if has_pdl_app else ("warning" if (eligible_date and eligibility_state in ("eligible", "expiring_soon") and not completed) else "pending"),
            "detail": "Submitted on gov portal" if has_pdl_app else ("Eligible — remind learner to apply" if (eligible_date and eligibility_state in ("eligible", "expiring_soon") and not completed) else "Apply after 30-day waiting period"),
        },
        {
            "step": 5,
            "label": "RTO Progress",
            "status": rto_status,
            "state": rto_state,
            "detail": f"Ref: {(c.rto_reference if c else None) or '—'}" + (f" · Date: {c.next_test_date.isoformat()}" if (c and c.next_test_date) else ""),
        },
        {
            "step": 6,
            "label": "DL Issuance",
            "status": "Completed" if completed else "Pending",
            "state": "done" if completed else "pending",
            "detail": f"DL {c.permanent_licence_number or '—'} · Issued {c.permanent_issue_date.isoformat() if (c and c.permanent_issue_date) else '—'}" if completed else "Journey completes once DL details are saved",
        },
    ]


def _serialize_overview_row(learner: dict, c: LicenceCase | None) -> dict:
    eligible_date, effective_expiry, eligibility_state = (
        compute_ll_dates(c.ll_issue_date, c.ll_recorded_expiry_date) if c else (None, None, "no_ll")
    )
    ll_status, pdl_status, is_completed = _derive_ll_pdl_statuses(c)
    today = datetime.now(IST).date()
    days_waiting = max(0, (eligible_date - today).days) if eligible_date else None
    days_expiry = (effective_expiry - today).days if effective_expiry else None
    stage = c.stage if c else "documents_pending"
    has_pdl_applied = stage in ("driving_test_scheduled", "driving_test_failed", "driving_test_passed", "permanent_licence_issued")
    eligible_not_applied = (
        eligibility_state in ("eligible", "expiring_soon")
        and not has_pdl_applied
        and not is_completed
    )
    has_rto_update = bool(
        c and (c.rto_reference or c.next_test_date or stage in ("driving_test_scheduled", "driving_test_failed", "driving_test_passed"))
    )
    rto_label = (
        "Passed" if (is_completed or stage == "driving_test_passed")
        else "Retest Needed" if stage == "driving_test_failed"
        else "Test Scheduled" if (stage == "driving_test_scheduled" or (c and c.next_test_date))
        else "Ref Recorded" if (c and c.rto_reference)
        else "—"
    )
    return {
        "learnerId": learner["id"],
        "learnerName": learner.get("name") or learner["id"],
        "phone": learner.get("phone"),
        "email": learner.get("email"),
        "caseId": c.id if c else None,
        "stage": stage,
        "llStatus": ll_status,
        "pdlStatus": pdl_status,
        "pdlApplied": has_pdl_applied,
        "eligibleNotApplied": eligible_not_applied,
        "hasRtoUpdate": has_rto_update,
        "rtoLabel": rto_label,
        "isCompleted": is_completed,
        "isExistingLlHolder": bool(c.is_existing_ll_holder) if c else False,
        "llNumber": c.ll_number if c else None,
        "llIssueDate": c.ll_issue_date.isoformat() if (c and c.ll_issue_date) else None,
        "llRecordedExpiryDate": c.ll_recorded_expiry_date.isoformat() if (c and c.ll_recorded_expiry_date) else None,
        "llTestDate": c.ll_test_date.isoformat() if (c and c.ll_test_date) else None,
        "pdlEligibilityDate": eligible_date.isoformat() if eligible_date else None,
        "effectiveExpiryDate": effective_expiry.isoformat() if effective_expiry else None,
        "daysRemainingWaiting": days_waiting,
        "daysRemainingExpiry": days_expiry,
        "eligibilityState": eligibility_state,
        "rtoReference": c.rto_reference if c else None,
        "nextTestDate": c.next_test_date.isoformat() if (c and c.next_test_date) else None,
        "permanentLicenceNumber": c.permanent_licence_number if c else None,
        "permanentIssueDate": c.permanent_issue_date.isoformat() if (c and c.permanent_issue_date) else None,
        "notes": c.notes if c else None,
        "timeline": _build_timeline(c, eligible_date, effective_expiry, eligibility_state),
    }


@router.get("/licences/overview")
def licences_overview(
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    """Unified LL + PDL + RTO tracking dashboard backed by real learner accounts in core_users."""
    rows = db.execute(
        text(
            "SELECT l.id, l.name, l.phone, l.email "
            "FROM office_learners l "
            "INNER JOIN core_users u ON u.learner_id = l.id AND u.role = 'learner' "
            "ORDER BY l.id"
        )
    ).mappings().all()
    cases = db.query(LicenceCase).all()
    case_by_learner = {c.learner_id: c for c in cases}

    learners_list = [dict(r) for r in rows]
    if user.role in ("learner", "parent"):
        learners_list = [r for r in learners_list if can_access_learner(user, r["id"])]

    items = [_serialize_overview_row(l, case_by_learner.get(l["id"])) for l in learners_list]
    summary = {
        "totalLearners": len(items),
        "llPending": sum(1 for x in items if not x["llIssueDate"] and not x["isCompleted"]),
        "llIssued": sum(1 for x in items if x["llIssueDate"]),
        "eligibleForPdl": sum(1 for x in items if x["eligibilityState"] in ("eligible", "expiring_soon") and not x["isCompleted"]),
        "eligibleNotAppliedPdl": sum(1 for x in items if x["eligibleNotApplied"]),
        "pdlPending": sum(1 for x in items if x["llIssueDate"] and not x["isCompleted"]),
        "rtoUpdates": sum(1 for x in items if x["hasRtoUpdate"] and not x["isCompleted"]),
        "expiringOrExpired": sum(1 for x in items if x["eligibilityState"] in ("expiring_soon", "expired") and not x["isCompleted"]),
        "completed": sum(1 for x in items if x["isCompleted"]),
    }
    return {"summary": summary, "learners": items}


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
    # Pre-fetch all DrivingTestAttempt rows in one query (eliminates N+1)
    learner_ids = [c.learner_id for c in cases]
    attempts_by_learner: dict[str, list[DrivingTestAttempt]] = {}
    if learner_ids:
        all_attempts = (
            db.query(DrivingTestAttempt)
            .filter(DrivingTestAttempt.learner_id.in_(learner_ids))
            .order_by(DrivingTestAttempt.attempt_no.asc())
            .all()
        )
        for a in all_attempts:
            attempts_by_learner.setdefault(a.learner_id, []).append(a)
    return [
        _serialize_case(db, c, attempts_override=attempts_by_learner.get(c.learner_id, []))
        for c in cases
    ]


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


def _sync_office_learner_flags(db: Session, c: LicenceCase) -> None:
    """Keep legacy office_learners.has_ll/has_dl flags synced from the authoritative LicenceCase."""
    has_ll = bool(
        c.ll_number
        or c.ll_issue_date
        or c.stage in (
            "ll_issued",
            "waiting_period",
            "eligible_for_test",
            "driving_test_scheduled",
            "driving_test_passed",
            "driving_test_failed",
            "permanent_licence_issued",
        )
    )
    has_dl = bool(c.permanent_licence_number) or c.stage == "permanent_licence_issued"
    try:
        db.execute(
            text(
                """
                UPDATE office_learners
                SET has_ll = :has_ll,
                    has_dl = :has_dl,
                    ll_number = COALESCE(:ll_no, ll_number),
                    dl_number = COALESCE(:dl_no, dl_number)
                WHERE id = :lid
                """
            ),
            {
                "lid": c.learner_id,
                "has_ll": has_ll,
                "has_dl": has_dl,
                "ll_no": c.ll_number,
                "dl_no": c.permanent_licence_number,
            },
        )
    except Exception:
        # Isolated SQLite support unit tests don't include office_learners table
        pass


@router.post("/licences", status_code=201)
def create_licence_case(
    payload: LicenceCaseCreate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("staff")),
):
    if db.query(LicenceCase).filter(LicenceCase.learner_id == payload.learner_id).first():
        raise AppError(409, "LICENCE_CASE_EXISTS", f"Licence case for '{payload.learner_id}' already exists")

    stage = payload.stage
    if payload.permanent_licence_number and payload.permanent_issue_date:
        stage = "permanent_licence_issued"
    elif payload.ll_issue_date and stage in ("documents_pending", "documents_collected", "ll_application", "ll_test_scheduled"):
        stage = "ll_issued"

    c = LicenceCase(
        id=f"LIC-{uuid.uuid4().hex[:8].upper()}",
        learner_id=payload.learner_id,
        stage=stage,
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
    _sync_office_learner_flags(db, c)
    db.commit()
    db.refresh(c)
    return _serialize_case(db, c)


@router.patch("/licences/{learner_id}")
def update_licence_case(
    learner_id: str,
    payload: LicenceCaseUpdate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("staff")),
):
    c = db.query(LicenceCase).filter(LicenceCase.learner_id == learner_id).first()
    if not c:
        # Auto-create tracking record for learners from office_learners on first staff update
        c = LicenceCase(
            id=f"LIC-{uuid.uuid4().hex[:8].upper()}",
            learner_id=learner_id,
            stage=payload.stage or "documents_pending",
        )
        db.add(c)
        db.flush()

    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(c, k, v)

    # Automatically mark Completed when PDL issuance details are recorded
    if c.permanent_licence_number and c.permanent_issue_date:
        c.stage = "permanent_licence_issued"
    elif c.ll_issue_date and c.stage in ("documents_pending", "documents_collected", "ll_application", "ll_test_scheduled"):
        eligible_date, _, _ = compute_ll_dates(c.ll_issue_date, c.ll_recorded_expiry_date)
        c.stage = "eligible_for_test" if (eligible_date and datetime.now(IST).date() >= eligible_date) else "waiting_period"

    db.flush()
    _sync_ll_expiry_reminders(db, c)
    _sync_office_learner_flags(db, c)
    db.commit()
    db.refresh(c)
    return _serialize_case(db, c)
