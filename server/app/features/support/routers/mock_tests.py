import json
import uuid
from collections import defaultdict
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, can_access_learner, get_current_user, require_roles
from app.features.support.models import MockAttempt, MockQuestion, ScheduledMockTest, SupportSetting
from app.features.support.services.alerts_helper import IST, cancel_notification_by_key, upsert_notification

router = APIRouter(tags=["support:mock-tests"])

TestType = Literal["theory", "mcq", "road_signs"]

TEST_TYPE_CATEGORIES: dict[str, list[str]] = {
    "theory": ["traffic_rules", "safety", "right_of_way"],
    "road_signs": ["road_signs"],
    "mcq": ["road_signs", "traffic_rules", "safety", "right_of_way"],
}

TEST_TYPE_LABELS: dict[str, str] = {
    "theory": "Theory (Rules & Safety)",
    "mcq": "Full MCQ Practice",
    "road_signs": "Road Signs",
}


def get_readiness_threshold(db: Session) -> int:
    row = db.query(SupportSetting).filter(SupportSetting.key == "theory_readiness_threshold").first()
    if row:
        try:
            return int(row.value)
        except ValueError:
            pass
    return settings.theory_readiness_threshold_percent


def _filter_questions_for_type(db: Session, category: str | None = None, test_type: str | None = None) -> list[MockQuestion]:
    q = db.query(MockQuestion).filter(MockQuestion.is_active == True)  # noqa: E712
    if category:
        q = q.filter(MockQuestion.category == category)
    elif test_type and test_type in TEST_TYPE_CATEGORIES:
        q = q.filter(MockQuestion.category.in_(TEST_TYPE_CATEGORIES[test_type]))
    return q.order_by(MockQuestion.id).all()


def _serialize_scheduled(row: ScheduledMockTest) -> dict:
    return {
        "id": row.id,
        "learnerId": row.learner_id,
        "learnerName": row.learner_name,
        "testType": row.test_type,
        "testTypeLabel": TEST_TYPE_LABELS.get(row.test_type, row.test_type.upper()),
        "scheduledDate": row.scheduled_date.isoformat(),
        "status": row.status,
        "attemptId": row.attempt_id,
        "scorePercent": row.score_percent,
        "notes": row.notes,
        "scheduledBy": row.scheduled_by,
        "createdAt": row.created_at.isoformat() if row.created_at else None,
    }


class MockSubmitRequest(CamelModel):
    learner_id: str | None = None
    answers: dict[str, int]  # questionId -> chosen option index
    scheduled_test_id: str | None = None
    test_type: str | None = None


class ScheduleTestRequest(CamelModel):
    learner_id: str
    test_type: TestType = "mcq"
    scheduled_date: date
    notes: str | None = None


@router.get("/mock-tests/questions")
def list_questions(
    category: str | None = Query(default=None),
    test_type: str | None = Query(default=None, alias="testType"),
    scheduled_test_id: str | None = Query(default=None, alias="scheduledTestId"),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    if user.role == "learner":
        lid = user.learner_id or ""
        q_sched = db.query(ScheduledMockTest).filter(
            ScheduledMockTest.learner_id == lid,
            ScheduledMockTest.status == "started",
        )
        if scheduled_test_id:
            q_sched = q_sched.filter(ScheduledMockTest.id == scheduled_test_id)
        active = q_sched.first()
        if not active:
            raise AppError(
                403,
                "EXAM_LOCKED",
                "Mock test is locked. Please wait for office staff to start your scheduled exam.",
            )
        test_type = active.test_type

    rows = _filter_questions_for_type(db, category=category, test_type=test_type)
    return [
        {
            "id": item.id,
            "category": item.category,
            "questionText": item.question_text,
            "signCode": item.sign_code,
            "options": json.loads(item.options_json),
        }
        for item in rows
    ]


@router.get("/mock-tests/scheduled-overview")
def get_scheduled_overview(
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    """Unified Mock Tests & Theory Readiness view: lists ALL real learners from Supabase."""
    threshold = get_readiness_threshold(db)

    # Only real learner accounts present in core_users (synced with Supabase)
    learner_rows = db.execute(
        text(
            "SELECT l.id, l.name, l.phone, l.email, l.document_status "
            "FROM office_learners l "
            "INNER JOIN core_users u ON u.learner_id = l.id AND u.role = 'learner' "
            "ORDER BY l.id"
        )
    ).mappings().all()
    user_rows = db.execute(
        text("SELECT learner_id, email FROM core_users WHERE role = 'learner' AND learner_id IS NOT NULL")
    ).mappings().all()
    login_email_by_learner = {u["learner_id"]: u["email"] for u in user_rows}
    enr_rows = db.execute(
        text(
            "SELECT learner_id, course_name_snapshot FROM office_enrollments "
            "WHERE status IN ('active', 'completed')"
        )
    ).mappings().all()
    enrolled_by_learner: dict[str, list[str]] = defaultdict(list)
    for e in enr_rows:
        if e["learner_id"]:
            enrolled_by_learner[e["learner_id"]].append(e["course_name_snapshot"] or "Course")

    # All attempts grouped by learner
    attempts = db.query(MockAttempt).order_by(MockAttempt.created_at.desc()).all()
    att_by_learner: dict[str, list[MockAttempt]] = defaultdict(list)
    for a in attempts:
        att_by_learner[a.learner_id].append(a)

    # All scheduled tests grouped by learner
    sched_rows = db.query(ScheduledMockTest).order_by(ScheduledMockTest.scheduled_date.desc(), ScheduledMockTest.created_at.desc()).all()
    sched_by_learner: dict[str, list[ScheduledMockTest]] = defaultdict(list)
    for s in sched_rows:
        sched_by_learner[s.learner_id].append(s)

    learners_out = []
    ready_count = 0
    for l in learner_rows:
        lid = l["id"]
        la = att_by_learner[lid]
        ls = sched_by_learner[lid]
        best = max((r.score_percent for r in la), default=0)
        latest = la[0].score_percent if la else 0
        is_ready = bool(la) and best >= threshold
        if is_ready:
            ready_count += 1
        active_sched = next((s for s in ls if s.status == "started"), None) or next(
            (s for s in ls if s.status == "scheduled"), None
        )
        learners_out.append(
            {
                "learnerId": lid,
                "name": l["name"] or lid,
                "phone": l["phone"],
                "email": l["email"],
                "loginEmail": login_email_by_learner.get(lid),
                "hasAccount": lid in login_email_by_learner,
                "isEnrolled": len(enrolled_by_learner[lid]) > 0,
                "enrolledCourses": enrolled_by_learner[lid],
                "documentStatus": l["document_status"],
                "totalAttempts": len(la),
                "latestScorePercent": latest,
                "bestScorePercent": best,
                "readinessStatus": "ready" if is_ready else ("needs_prep" if la else "not_attempted"),
                "activeScheduledTest": _serialize_scheduled(active_sched) if active_sched else None,
                "scheduledHistory": [_serialize_scheduled(s) for s in ls[:5]],
            }
        )

    return {
        "thresholdPercent": threshold,
        "summary": {
            "totalLearners": len(learners_out),
            "readyForTheory": ready_count,
            "scheduledCount": sum(1 for s in sched_rows if s.status in ("scheduled", "started")),
            "liveCount": sum(1 for s in sched_rows if s.status == "started"),
            "completedCount": sum(1 for s in sched_rows if s.status == "completed"),
        },
        "learners": learners_out,
    }


@router.get("/mock-tests/scheduled")
def list_scheduled_tests(
    learner_id: str | None = Query(default=None, alias="learnerId"),
    status: str | None = Query(default=None),
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    q = db.query(ScheduledMockTest)
    if user.role == "learner":
        target = user.learner_id or ""
        q = q.filter(ScheduledMockTest.learner_id == target)
    elif learner_id:
        if not can_access_learner(user, learner_id):
            raise AppError(403, "FORBIDDEN", "Not allowed to view scheduled tests for this learner")
        q = q.filter(ScheduledMockTest.learner_id == learner_id)

    if status:
        q = q.filter(ScheduledMockTest.status == status)
    return [_serialize_scheduled(r) for r in q.order_by(ScheduledMockTest.scheduled_date.desc(), ScheduledMockTest.created_at.desc()).all()]


@router.post("/mock-tests/scheduled", status_code=201)
def schedule_mock_test(
    payload: ScheduleTestRequest,
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    if payload.scheduled_date < datetime.now(IST).date():
        raise AppError(422, "INVALID_DATE", "Scheduled test date cannot be in the past")

    try:
        row = db.execute(
            text("SELECT id, name FROM office_learners WHERE id = :lid"),
            {"lid": payload.learner_id},
        ).mappings().first()
    except Exception:
        row = db.execute(
            text("SELECT learner_id AS id, name FROM core_users WHERE learner_id = :lid"),
            {"lid": payload.learner_id},
        ).mappings().first()
    if not row:
        raise AppError(404, "LEARNER_NOT_FOUND", f"Learner '{payload.learner_id}' not found")

    enrolled_count = db.execute(
        text(
            "SELECT COUNT(*) FROM office_enrollments "
            "WHERE learner_id = :lid AND status IN ('active', 'completed')"
        ),
        {"lid": row["id"]},
    ).scalar() or 0
    if int(enrolled_count) == 0:
        raise AppError(
            409,
            "LEARNER_NOT_ENROLLED",
            "Cannot schedule a mock test: learner has not enrolled in any course.",
        )

    rec = ScheduledMockTest(
        id=f"STST-{uuid.uuid4().hex[:8].upper()}",
        learner_id=row["id"],
        learner_name=row["name"] or row["id"],
        test_type=payload.test_type,
        scheduled_date=payload.scheduled_date,
        status="scheduled",
        notes=payload.notes.strip() if payload.notes else None,
        scheduled_by=user.name,
    )
    db.add(rec)
    db.flush()

    upsert_notification(
        db,
        dedupe_key=f"scheduled-mock:{rec.id}",
        notification_type="mock_test",
        title=f"{TEST_TYPE_LABELS.get(rec.test_type, rec.test_type)} Scheduled",
        message=f"Office staff scheduled a {TEST_TYPE_LABELS.get(rec.test_type, rec.test_type)} test for you on {rec.scheduled_date.isoformat()}. Open Mock Tests to attempt it.",
        learner_id=rec.learner_id,
        recipient_role="learner",
        source_id=rec.id,
        due_at=datetime.now(IST),
    )

    db.commit()
    db.refresh(rec)
    return _serialize_scheduled(rec)


@router.post("/mock-tests/scheduled/{test_id}/start")
def start_scheduled_test(
    test_id: str,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    rec = db.query(ScheduledMockTest).filter(ScheduledMockTest.id == test_id).first()
    if not rec:
        raise AppError(404, "SCHEDULED_TEST_NOT_FOUND", f"Scheduled test '{test_id}' not found")
    if rec.status == "completed":
        raise AppError(409, "EXAM_ALREADY_COMPLETED", "Cannot start an already completed examination.")
    rec.status = "started"
    upsert_notification(
        db,
        dedupe_key=f"started-mock:{rec.id}",
        notification_type="mock_test",
        title=f"{TEST_TYPE_LABELS.get(rec.test_type, rec.test_type)} Started — Join Now",
        message=f"Office staff has started your {TEST_TYPE_LABELS.get(rec.test_type, rec.test_type)}. Open Mock Tests in your Student Portal to begin your exam.",
        learner_id=rec.learner_id,
        recipient_role="learner",
        source_id=rec.id,
        due_at=datetime.now(IST),
    )
    db.commit()
    db.refresh(rec)
    return _serialize_scheduled(rec)


@router.post("/mock-tests/scheduled/{test_id}/lock")
def lock_scheduled_test(
    test_id: str,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    rec = db.query(ScheduledMockTest).filter(ScheduledMockTest.id == test_id).first()
    if not rec:
        raise AppError(404, "SCHEDULED_TEST_NOT_FOUND", f"Scheduled test '{test_id}' not found")
    if rec.status == "completed":
        raise AppError(409, "EXAM_ALREADY_COMPLETED", "Cannot lock an already completed examination.")
    rec.status = "scheduled"
    cancel_notification_by_key(db, f"started-mock:{rec.id}")
    db.commit()
    db.refresh(rec)
    return _serialize_scheduled(rec)


@router.delete("/mock-tests/scheduled/{test_id}")
def cancel_scheduled_test(
    test_id: str,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    rec = db.query(ScheduledMockTest).filter(ScheduledMockTest.id == test_id).first()
    if not rec:
        raise AppError(404, "SCHEDULED_TEST_NOT_FOUND", f"Scheduled test '{test_id}' not found")
    cancel_notification_by_key(db, f"scheduled-mock:{rec.id}")
    upsert_notification(
        db,
        dedupe_key=f"cancelled-mock:{rec.id}",
        notification_type="mock_test",
        title=f"{TEST_TYPE_LABELS.get(rec.test_type, rec.test_type)} Cancelled",
        message=f"Your scheduled {TEST_TYPE_LABELS.get(rec.test_type, rec.test_type)} on {rec.scheduled_date.isoformat()} was cancelled by office staff.",
        learner_id=rec.learner_id,
        recipient_role="learner",
        source_id=rec.id,
        due_at=datetime.now(IST),
    )
    db.delete(rec)
    db.commit()
    return {"deleted": True, "id": test_id}


class QuestionUpsertRequest(CamelModel):
    category: Literal["road_signs", "traffic_rules", "safety", "right_of_way"] = "traffic_rules"
    question_text: str
    sign_code: str | None = None
    options: list[str]
    correct_index: int
    explanation: str
    is_active: bool = True


@router.get("/mock-tests/questions/admin")
def list_questions_admin(
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    rows = db.query(MockQuestion).order_by(MockQuestion.id).all()
    return [
        {
            "id": item.id,
            "category": item.category,
            "questionText": item.question_text,
            "signCode": item.sign_code,
            "options": json.loads(item.options_json),
            "correctIndex": item.correct_index,
            "explanation": item.explanation,
            "isActive": bool(item.is_active),
        }
        for item in rows
    ]


@router.post("/mock-tests/questions", status_code=201)
def create_question(
    payload: QuestionUpsertRequest,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    q_text = payload.question_text.strip()
    opts = [o.strip() for o in payload.options if o and o.strip()]
    if not q_text:
        raise AppError(422, "INVALID_QUESTION", "Question text cannot be empty.")
    if len(opts) < 2:
        raise AppError(422, "INVALID_OPTIONS", "Provide at least 2 non-empty answer options.")
    if payload.correct_index < 0 or payload.correct_index >= len(opts):
        raise AppError(422, "INVALID_CORRECT_INDEX", "Correct answer index is out of range.")
    if not payload.explanation.strip():
        raise AppError(422, "INVALID_EXPLANATION", "Explanation cannot be empty.")

    item = MockQuestion(
        id=f"Q-{uuid.uuid4().hex[:6].upper()}",
        category=payload.category,
        question_text=q_text,
        sign_code=payload.sign_code or None,
        options_json=json.dumps(opts),
        correct_index=payload.correct_index,
        explanation=payload.explanation.strip(),
        is_active=payload.is_active,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return {
        "id": item.id,
        "category": item.category,
        "questionText": item.question_text,
        "signCode": item.sign_code,
        "options": opts,
        "correctIndex": item.correct_index,
        "explanation": item.explanation,
        "isActive": bool(item.is_active),
    }


@router.patch("/mock-tests/questions/{question_id}")
def update_question(
    question_id: str,
    payload: QuestionUpsertRequest,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    item = db.query(MockQuestion).filter(MockQuestion.id == question_id).first()
    if not item:
        raise AppError(404, "QUESTION_NOT_FOUND", f"Question '{question_id}' not found.")
    opts = [o.strip() for o in payload.options if o and o.strip()]
    if not payload.question_text.strip() or len(opts) < 2 or not (0 <= payload.correct_index < len(opts)):
        raise AppError(422, "INVALID_QUESTION", "Provide valid question text, >= 2 options, and a valid correct answer.")
    item.category = payload.category
    item.question_text = payload.question_text.strip()
    item.sign_code = payload.sign_code or None
    item.options_json = json.dumps(opts)
    item.correct_index = payload.correct_index
    item.explanation = payload.explanation.strip()
    item.is_active = payload.is_active
    db.commit()
    db.refresh(item)
    return {
        "id": item.id,
        "category": item.category,
        "questionText": item.question_text,
        "signCode": item.sign_code,
        "options": opts,
        "correctIndex": item.correct_index,
        "explanation": item.explanation,
        "isActive": bool(item.is_active),
    }


@router.get("/mock-tests/results")
def list_all_results_admin(
    q: str | None = Query(default=None),
    outcome: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    learner_rows = db.execute(text("SELECT id, name FROM office_learners")).mappings().all()
    names = {r["id"]: r["name"] for r in learner_rows}
    rows = db.query(MockAttempt).order_by(MockAttempt.created_at.desc()).all()
    needle = (q or "").strip().lower()
    out = []
    for r in rows:
        name = names.get(r.learner_id, r.learner_id)
        if needle and needle not in r.learner_id.lower() and needle not in name.lower() and needle not in r.id.lower():
            continue
        res_outcome = "pass" if r.passed_threshold else "fail"
        if outcome and res_outcome != outcome.lower():
            continue
        out.append({
            "attemptId": r.id,
            "learnerId": r.learner_id,
            "learnerName": name,
            "totalQuestions": r.total_questions,
            "correctCount": r.correct_count,
            "scorePercent": r.score_percent,
            "thresholdUsed": r.threshold_used,
            "outcome": res_outcome,
            "status": "completed",
            "createdAt": r.created_at.isoformat() if r.created_at else None,
        })
    return out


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

    scheduled_rec: ScheduledMockTest | None = None
    effective_test_type = payload.test_type

    if user.role == "learner":
        if not payload.scheduled_test_id:
            raise AppError(
                403,
                "EXAM_LOCKED",
                "Mock test is locked. Please wait for office staff to start your scheduled exam.",
            )
        scheduled_rec = db.query(ScheduledMockTest).filter(ScheduledMockTest.id == payload.scheduled_test_id).first()
        if not scheduled_rec or scheduled_rec.learner_id != learner_id:
            raise AppError(403, "FORBIDDEN", "This scheduled examination is not assigned to your account.")
        if scheduled_rec.status == "completed":
            raise AppError(409, "EXAM_ALREADY_COMPLETED", "This scheduled examination has already been submitted.")
        if scheduled_rec.status != "started":
            raise AppError(
                403,
                "EXAM_LOCKED",
                "This examination is locked until office staff starts it.",
            )
        effective_test_type = scheduled_rec.test_type
    elif payload.scheduled_test_id:
        scheduled_rec = db.query(ScheduledMockTest).filter(ScheduledMockTest.id == payload.scheduled_test_id).first()
        if scheduled_rec:
            if scheduled_rec.status == "completed":
                raise AppError(409, "EXAM_ALREADY_COMPLETED", "This scheduled examination has already been submitted.")
            effective_test_type = scheduled_rec.test_type

    questions = _filter_questions_for_type(db, test_type=effective_test_type)
    if not questions:
        raise AppError(404, "NO_QUESTIONS", "Question bank is empty for this test type")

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
    db.flush()

    if scheduled_rec and scheduled_rec.status in ("scheduled", "started"):
        scheduled_rec.status = "completed"
        scheduled_rec.attempt_id = attempt.id
        scheduled_rec.score_percent = score_pct
        cancel_notification_by_key(db, f"scheduled-mock:{scheduled_rec.id}")
        cancel_notification_by_key(db, f"started-mock:{scheduled_rec.id}")
        upsert_notification(
            db,
            dedupe_key=f"completed-mock-staff:{attempt.id}",
            notification_type="mock_test",
            title=f"Mock Test Completed ({learner_id})",
            message=f"{learner_id} completed {TEST_TYPE_LABELS.get(effective_test_type or 'mcq', 'Mock Test')} with {score_pct}% ({'Pass' if passed else 'Fail'}).",
            learner_id=learner_id,
            recipient_role="staff",
            source_id=attempt.id,
            due_at=datetime.now(IST),
        )

    db.commit()
    db.refresh(attempt)

    return {
        "id": attempt.id,
        "learnerId": attempt.learner_id,
        "scheduledTestId": scheduled_rec.id if scheduled_rec else None,
        "testType": effective_test_type or "mcq",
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
