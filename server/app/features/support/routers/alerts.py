from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, get_current_user
from app.features.support.models import Notification
from app.features.support.services.alerts_helper import IST, cancel_notification_by_key, upsert_notification

router = APIRouter(tags=["support:alerts"])


class AlertCreate(CamelModel):
    dedupe_key: str
    recipient_user_id: str | None = None
    recipient_role: str | None = None
    learner_id: str | None = None
    notification_type: str = "general"
    title: str = "FirstGear Alert"
    message: str | None = None
    text: str | None = None  # alias matching shared contract
    source_id: str | None = None
    due_at: datetime | None = None


class AlertOut(CamelModel):
    id: str
    dedupe_key: str
    recipient_user_id: str | None = None
    recipient_role: str | None = None
    learner_id: str | None = None
    notification_type: str
    title: str
    message: str
    source_id: str | None = None
    due_at: datetime
    is_read: bool
    is_cancelled: bool
    created_at: datetime | None = None


def _recipient_filter(user: CurrentUser):
    clauses = [Notification.recipient_user_id == user.user_id]
    if user.role in ("admin", "staff"):
        clauses.append(Notification.recipient_role.in_(["admin", "staff"]))
    else:
        clauses.append(Notification.recipient_role == user.role)
    if user.learner_id:
        clauses.append(Notification.learner_id == user.learner_id)
    if user.linked_learner_ids:
        clauses.append(Notification.learner_id.in_(user.linked_learner_ids))
    base = or_(*clauses)
    if user.role in ("admin", "staff"):
        return and_(base, Notification.notification_type != "mock_test")
    return base


@router.get("/alerts", response_model=list[AlertOut])
def list_alerts(
    include_future: bool = Query(default=True, alias="includeFuture"),
    as_of: datetime | None = Query(default=None, alias="asOf"),
    unread_only: bool = Query(default=False, alias="unreadOnly"),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    q = db.query(Notification).filter(
        Notification.is_cancelled == False,  # noqa: E712
        _recipient_filter(user),
    )
    if not include_future:
        cutoff = as_of or datetime.now(IST)
        q = q.filter(Notification.due_at <= cutoff)
    if unread_only:
        q = q.filter(Notification.is_read == False)  # noqa: E712
    return q.order_by(Notification.due_at.desc(), Notification.created_at.desc()).all()


@router.get("/alerts/unread-count")
def get_unread_count(
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    count = (
        db.query(Notification)
        .filter(
            Notification.is_cancelled == False,  # noqa: E712
            Notification.is_read == False,  # noqa: E712
            _recipient_filter(user),
        )
        .count()
    )
    return {"unreadCount": count}


@router.post("/alerts", response_model=AlertOut, status_code=201)
def create_or_upsert_alert(
    payload: AlertCreate,
    db: Session = Depends(get_db),
):
    """Integration API callable by Atharv and Rutraj. Upserts by dedupeKey to prevent duplicates."""
    body_text = (payload.message or payload.text or "").strip()
    if not body_text:
        raise AppError(422, "MESSAGE_REQUIRED", "Provide 'message' or 'text'")
    if not (payload.recipient_user_id or payload.recipient_role or payload.learner_id):
        raise AppError(422, "RECIPIENT_REQUIRED", "Provide recipientUserId, recipientRole, or learnerId")

    notif = upsert_notification(
        db,
        dedupe_key=payload.dedupe_key.strip(),
        notification_type=payload.notification_type,
        title=payload.title.strip(),
        message=body_text,
        recipient_user_id=payload.recipient_user_id,
        recipient_role=payload.recipient_role,
        learner_id=payload.learner_id,
        source_id=payload.source_id,
        due_at=payload.due_at,
    )
    db.commit()
    db.refresh(notif)
    return notif


@router.patch("/alerts/{alert_id}/read", response_model=AlertOut)
def mark_alert_read(
    alert_id: str,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    notif = (
        db.query(Notification)
        .filter(Notification.id == alert_id, _recipient_filter(user))
        .first()
    )
    if not notif:
        raise AppError(404, "ALERT_NOT_FOUND", "Alert not found or access denied")
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return notif


@router.post("/alerts/mark-all-read")
def mark_all_read(
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    rows = (
        db.query(Notification)
        .filter(
            Notification.is_cancelled == False,  # noqa: E712
            Notification.is_read == False,  # noqa: E712
            _recipient_filter(user),
        )
        .all()
    )
    for r in rows:
        r.is_read = True
    db.commit()
    return {"markedRead": len(rows)}


@router.delete("/alerts/{dedupe_key}")
def cancel_alert(
    dedupe_key: str,
    db: Session = Depends(get_db),
):
    """Cancel an obsolete reminder by dedupeKey when an event is rescheduled or cancelled."""
    cancelled = cancel_notification_by_key(db, dedupe_key)
    if not cancelled:
        raise AppError(404, "ALERT_NOT_FOUND", f"No alert found with key '{dedupe_key}'")
    db.commit()
    return {"dedupeKey": dedupe_key, "cancelled": True}
