from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.features.support.models import Notification

IST = ZoneInfo("Asia/Kolkata")


def upsert_notification(
    db: Session,
    *,
    dedupe_key: str,
    notification_type: str,
    title: str,
    message: str,
    recipient_user_id: str | None = None,
    recipient_role: str | None = None,
    learner_id: str | None = None,
    source_id: str | None = None,
    due_at: datetime | None = None,
) -> Notification:
    target_due = due_at or datetime.now(IST)
    existing = db.query(Notification).filter(Notification.dedupe_key == dedupe_key).first()
    if existing:
        existing.notification_type = notification_type
        existing.title = title
        existing.message = message
        existing.recipient_user_id = recipient_user_id
        existing.recipient_role = recipient_role
        existing.learner_id = learner_id
        existing.source_id = source_id
        existing.due_at = target_due
        existing.is_cancelled = False
        db.flush()
        return existing

    notif = Notification(
        id=f"NTF-{abs(hash(dedupe_key)) % 10_000_000:07d}",
        dedupe_key=dedupe_key,
        recipient_user_id=recipient_user_id,
        recipient_role=recipient_role,
        learner_id=learner_id,
        notification_type=notification_type,
        title=title,
        message=message,
        source_id=source_id,
        due_at=target_due,
        is_read=False,
        is_cancelled=False,
    )
    db.add(notif)
    db.flush()
    return notif


def cancel_notification_by_key(db: Session, dedupe_key: str) -> bool:
    existing = db.query(Notification).filter(Notification.dedupe_key == dedupe_key).first()
    if not existing:
        return False
    existing.is_cancelled = True
    db.flush()
    return True
