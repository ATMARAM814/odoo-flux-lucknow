import json
import uuid
from collections import defaultdict

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, can_access_learner, get_current_user
from app.features.support.models import MockAttempt, MockQuestion, SupportSetting

router = APIRouter(tags=["support:mock-tests"])


def get_readiness_threshold(db: Session) -> int:
    row = db.query(SupportSetting).filter(SupportSetting.key == "theory_readiness_threshold").first()
    if row:
        try:
            return int(row.value)
        except ValueError:
            pass
    return settings.theory_readiness_threshold_percent


class MockSubmitRequest(CamelModel):
    learner_id: str | None = None
    answers: dict[str, int]  # questionId -> chosen option index


@router.get("/mock-tests/questions")
def list_questions(
    category: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(get_current_user),
):
    q = db.query(MockQuestion).filter(MockQuestion.is_active == True)  # noqa: E712
    if category:
        q = q.filter(MockQuestion.category == category)
    return [
        {
            "id": item.id,
            "category": item.category,
            "questionText": item.question_text,
            "signCode": item.sign_code,
            "options": json.loads(item.options_json),
        }
        for item in q.order_by(MockQuestion.id).all()
    ]


@router.post("/mock-tests/submit", status_code=201)
def submit_mock_test(
    payload: MockSubmitRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    learner_id = payload.learner_id or user.learner_id
    if not learner_id:
        raise AppError(422, "LEARNER_ID_REQUIRED", "learnerId is required for non-learner accounts")
    if not can_access_learner(user, learner_id) or user.role == "parent":
        raise AppError(403, "FORBIDDEN", "Not allowed to submit a mock test for this learner")

    questions = db.query(MockQuestion).filter(MockQuestion.is_active == True).order_by(MockQuestion.id).all()  # noqa: E712
    if not questions:
        raise AppError(404, "NO_QUESTIONS", "Question bank is empty")

    threshold = get_readiness_threshold(db)
    correct_count = 0
    cat_stats: dict[str, dict[str, int]] = defaultdict(lambda: {"correct": 0, "total": 0})
    corrections = []

    for q in questions:
        chosen = payload.answers.get(q.id)
        is_correct = chosen == q.correct_index
        if is_correct:
            correct_count += 1
        cat_stats[q.category]["total"] += 1
        if is_correct:
            cat_stats[q.category]["correct"] += 1
        corrections.append(
            {
                "questionId": q.id,
                "questionText": q.question_text,
                "category": q.category,
                "chosenIndex": chosen,
                "correctIndex": q.correct_index,
                "isCorrect": is_correct,
                "explanation": q.explanation,
                "options": json.loads(q.options_json),
            }
        )

    total = len(questions)
    score_pct = int(round((correct_count / total) * 100)) if total else 0
    passed = score_pct >= threshold

    weak_categories = [
        cat for cat, s in cat_stats.items() if s["total"] > 0 and (s["correct"] / s["total"]) * 100 < threshold
    ]

    attempt = MockAttempt(
        id=f"MOCK-{uuid.uuid4().hex[:8].upper()}",
        learner_id=learner_id,
        total_questions=total,
        correct_count=correct_count,
        score_percent=score_pct,
        passed_threshold=passed,
        threshold_used=threshold,
        category_breakdown_json=json.dumps(cat_stats),
        answers_json=json.dumps(payload.answers),
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    return {
        "id": attempt.id,
        "learnerId": attempt.learner_id,
        "totalQuestions": total,
        "correctCount": correct_count,
        "incorrectCount": total - correct_count,
        "scorePercent": score_pct,
        "passedThreshold": passed,
        "thresholdUsed": threshold,
        "categoryBreakdown": dict(cat_stats),
        "weakCategories": weak_categories,
        "corrections": corrections,
        "disclaimer": "Practice mock test only. Not the official government examination.",
    }


@router.get("/mock-tests/attempts/{learner_id}")
def get_mock_attempts(
    learner_id: str,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    if not can_access_learner(user, learner_id):
        raise AppError(403, "FORBIDDEN", "Not allowed to view this learner's mock test history")

    rows = (
        db.query(MockAttempt)
        .filter(MockAttempt.learner_id == learner_id)
        .order_by(MockAttempt.created_at.desc())
        .all()
    )
    best = max((r.score_percent for r in rows), default=0)
    latest = rows[0].score_percent if rows else 0
    return {
        "learnerId": learner_id,
        "totalAttempts": len(rows),
        "latestScorePercent": latest,
        "bestScorePercent": best,
        "thresholdPercent": get_readiness_threshold(db),
        "attempts": [
            {
                "id": r.id,
                "totalQuestions": r.total_questions,
                "correctCount": r.correct_count,
                "scorePercent": r.score_percent,
                "passedThreshold": r.passed_threshold,
                "thresholdUsed": r.threshold_used,
                "categoryBreakdown": json.loads(r.category_breakdown_json),
                "createdAt": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }
