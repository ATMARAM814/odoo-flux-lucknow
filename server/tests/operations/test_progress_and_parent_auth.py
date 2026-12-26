"""Tests for Module 7 (Progress & Handover) & Module 8 (Parent Authorization)."""
from tests.operations.conftest import auth_headers


def test_handover_instructor_sees_weak_skills_and_readiness_disclaimer(client):
    resp = client.get("/api/v1/operations/progress/L01", headers=auth_headers("U-I04"))
    assert resp.status_code == 200
    data = resp.json()
    weak_codes = {w["skillCode"] for w in data["weakAreas"]}
    assert "reverse_parking" in weak_codes
    assert "hill_start" in weak_codes
    assert "NOT official RTO" in data["readiness"]["disclaimer"]
    assert data["handoverSummary"]["lastInstructor"] == "Rajesh Pawar"


def test_parent_authorization_and_readonly_access(client):
    # Linked parent U-P01 CAN view L01 progress
    ok = client.get("/api/v1/operations/progress/L01", headers=auth_headers("U-P01"))
    assert ok.status_code == 200

    # Linked parent U-P01 CANNOT view unrelated learner L02
    denied = client.get("/api/v1/operations/progress/L02", headers=auth_headers("U-P01"))
    assert denied.status_code == 403

    # Parent CANNOT submit feedback or create bookings
    fb_denied = client.post(
        "/api/v1/operations/lessons/B12/feedback",
        headers=auth_headers("U-P01"),
        json={"topicsCovered": ["Test"], "skillRatings": []},
    )
    assert fb_denied.status_code == 403


def test_feedback_submission_updates_progress_without_duplicates(client):
    r1 = client.post(
        "/api/v1/operations/lessons/B12/feedback",
        headers=auth_headers("U-I02"),
        json={
            "topicsCovered": ["Reverse Parking", "Hill Start"],
            "skillRatings": [
                {"skillCode": "reverse_parking", "rating": 4},
                {"skillCode": "hill_start", "rating": 4},
            ],
            "feedbackText": "Huge improvement today!",
            "recommendedNextPractice": "Full mock test route",
        },
    )
    assert r1.status_code == 201
    # Re-submit same lesson feedback -> should update cleanly, not duplicate
    r2 = client.post(
        "/api/v1/operations/lessons/B12/feedback",
        headers=auth_headers("U-I02"),
        json={
            "topicsCovered": ["Reverse Parking", "Hill Start"],
            "skillRatings": [
                {"skillCode": "reverse_parking", "rating": 5},
                {"skillCode": "hill_start", "rating": 4},
            ],
            "feedbackText": "Test ready on reverse parking!",
            "recommendedNextPractice": "Full mock test route",
        },
    )
    assert r2.status_code == 201

    prog = client.get("/api/v1/operations/progress/L01", headers=auth_headers("U-L01")).json()
    b12_entries = [f for f in prog["feedbackHistory"] if f["lessonId"] == "B12"]
    assert len(b12_entries) == 1
    rp = next(s for s in prog["skills"] if s["skillCode"] == "reverse_parking")
    assert rp["rating"] == 5
