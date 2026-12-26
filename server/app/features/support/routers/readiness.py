import json

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, can_access_learner, get_current_user, require_roles
from app.features.support.adapters.provider import get_office_adapter, get_operations_adapter
from app.features.support.models import LicenceCase, MockAttempt, SupportSetting
from app.features.support.routers.mock_tests import get_readiness_threshold

router = APIRouter(tags=["support:readiness"])


class ThresholdUpdate(CamelModel):
    threshold_percent: int


def _build_learner_readiness(db: Session, learner_id: str) -> dict:
    threshold = get_readiness_threshold(db)
    attempts = (
        db.query(MockAttempt)
        .filter(MockAttempt.learner_id == learner_id)
        .order_by(MockAttempt.created_at.desc())
        .all()
    )
    latest = attempts[0] if attempts else None
    best_pct = max((a.score_percent for a in attempts), default=0)
    latest_pct = latest.score_percent if latest else 0
    ready = bool(latest and latest.score_percent >= threshold)

    weak_topics: list[str] = []
    if latest:
        breakdown = json.loads(latest.category_breakdown_json)
        weak_topics = [
            cat for cat, s in breakdown.items() if s.get("total", 0) > 0 and (s["correct"] / s["total"]) * 100 < threshold
        ]

    lic = db.query(LicenceCase).filter(LicenceCase.learner_id == learner_id).first()
    office = get_office_adapter()
    ops = get_operations_adapter()
    learner = office.get_learner(learner_id) or {}
    practical = ops.get_practical_progress(learner_id)

    return {
        "learnerId": learner_id,
        "learnerName": learner.get("name", learner_id),
        "thresholdPercent": threshold,
        "status": "ready" if ready else "needs_preparation",
        "ready": ready,
        "recentScorePercent": latest_pct,
        "mockBestPercent": best_pct,
        "totalMockAttempts": len(attempts),
        "weakTopics": weak_topics,
        "licenceStage": lic.stage if lic else "not_started",
        "nextTestDate": lic.next_test_date.isoformat() if lic and lic.next_test_date else None,
        "practicalProgress": practical,
    }


@router.get("/readiness")
def list_readiness(
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    office = get_office_adapter()
    learner_ids = [l["id"] for l in office.list_learners() if l["id"] != "L03"]
    if user.role in ("learner", "parent"):
        learner_ids = [lid for lid in learner_ids if can_access_learner(user, lid)]
    return {
        "thresholdPercent": get_readiness_threshold(db),
        "ruleNote": "Configurable school rule for demonstration.",
        "learners": [_build_learner_readiness(db, lid) for lid in learner_ids],
    }


@router.patch("/readiness/threshold")
def update_threshold(
    payload: ThresholdUpdate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    if not (40 <= payload.threshold_percent <= 100):
        raise AppError(422, "INVALID_THRESHOLD", "Threshold must be between 40 and 100 percent")
    row = db.query(SupportSetting).filter(SupportSetting.key == "theory_readiness_threshold").first()
    if not row:
        row = SupportSetting(
            key="theory_readiness_threshold",
            value=str(payload.threshold_percent),
            description="Configurable school rule for theory test readiness.",
        )
        db.add(row)
    else:
        row.value = str(payload.threshold_percent)
    db.commit()
    return {"thresholdPercent": payload.threshold_percent}


@router.get("/summary/{learner_id}")
def get_learner_summary(
    learner_id: str,
    db: Session = Depends(get_db),
):
    """Integration API returning theory readiness, licence stage & peer practical skills."""
    data = _build_learner_readiness(db, learner_id)
    practical = data.get("practicalProgress") or {}
    return {
        "learnerId": learner_id,
        "skills": practical.get("skills", {}),
        "mockBestPercent": data["mockBestPercent"],
        "recentScorePercent": data["recentScorePercent"],
        "ready": data["ready"],
        "thresholdPercent": data["thresholdPercent"],
        "licenceStage": data["licenceStage"],
        "nextTestDate": data["nextTestDate"],
    }
