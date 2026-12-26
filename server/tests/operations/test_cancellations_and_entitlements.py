"""Tests for Module 5 (Cancel/Reschedule policy) & Module 6 (Completion, Entitlements, Simulator, Extras)."""
from datetime import timedelta
from app.core.security import CurrentUser
from app.core.time_utils import demo_day_date_str, parse_hhmm
from app.features.operations import service
from app.features.operations.adapters import mock_event_logs
from tests.operations.conftest import auth_headers


def test_early_and_late_cancellation_exact_180_min_boundary(test_db):
    db, _ = test_db
    d = demo_day_date_str(1)
    staff = CurrentUser(user_id="U-STAFF", email="staff@firstgear.in", name="Staff", role="staff")

    # Book two lessons at 07:00
    l_early = service.create_booking(
        db,
        {
            "learnerId": "L04",
            "enrollmentId": "E04",
            "kind": "road",
            "start": f"{d}T07:00:00+05:30",
            "end": f"{d}T07:45:00+05:30",
            "vehicleId": "V02",
            "instructorId": "I02",
        },
        user=staff,
    )
    l_late = service.create_booking(
        db,
        {
            "learnerId": "L04",
            "enrollmentId": "E04",
            "kind": "road",
            "start": f"{d}T08:00:00+05:30",
            "end": f"{d}T08:45:00+05:30",
            "vehicleId": "V02",
            "instructorId": "I02",
        },
        user=staff,
    )

    # Exactly 180 minutes before 07:00 is 04:00 -> MUST NOT consume credit
    res_early = service.cancel_lesson(db, l_early["id"], user=staff, now_override=parse_hhmm(d, "04:00"))
    assert res_early["status"] == "cancelled"
    assert res_early["consumed"] is False

    # 179 minutes before 08:00 is 05:01 -> MUST consume credit
    res_late = service.cancel_lesson(db, l_late["id"], user=staff, now_override=parse_hhmm(d, "05:01"))
    assert res_late["status"] == "late_cancelled"
    assert res_late["consumed"] is True


def test_duplicate_lesson_completion_and_simulator_isolation(client):
    usage_before = client.get("/api/v1/operations/usage?learnerId=L01", headers=auth_headers("U-STAFF")).json()
    assert usage_before["completedIncluded"] == 11
    assert usage_before["simulatorCount"] == 2
    assert usage_before["remaining"] == 9

    # Complete B12 twice
    c1 = client.post(
        "/api/v1/operations/lessons/B12/complete",
        headers=auth_headers("U-I02"),
        json={"actualMinutes": 45, "driverId": "L01"},
    )
    c2 = client.post(
        "/api/v1/operations/lessons/B12/complete",
        headers=auth_headers("U-I02"),
        json={"actualMinutes": 45, "driverId": "L01"},
    )
    assert c1.status_code == 200 and c2.status_code == 200
    assert c1.json()["completedAt"] == c2.json()["completedAt"]

    usage_after = client.get("/api/v1/operations/usage?learnerId=L01", headers=auth_headers("U-STAFF")).json()
    assert usage_after["consumed"] == 12
    assert usage_after["remaining"] == 8
    assert usage_after["simulatorCount"] == 2


def test_extra_lesson_and_billing_sync_once(client, demo_date):
    resp = client.post(
        "/api/v1/operations/bookings",
        headers=auth_headers("U-STAFF"),
        json={
            "learnerId": "L01",
            "enrollmentId": "E01",
            "kind": "extra",
            "start": f"{demo_date}T11:00:00+05:30",
            "end": f"{demo_date}T11:45:00+05:30",
            "vehicleId": "V02",
            "instructorId": "I02",
            "confirmExtraCharge": True,
        },
    )
    assert resp.status_code == 201
    lesson_id = resp.json()["id"]
    assert resp.json()["chargePaise"] == 45000

    client.post(
        f"/api/v1/operations/lessons/{lesson_id}/complete",
        headers=auth_headers("U-I02"),
        json={"actualMinutes": 45, "driverId": "L01"},
    )
    # Repeat completion
    client.post(
        f"/api/v1/operations/lessons/{lesson_id}/complete",
        headers=auth_headers("U-I02"),
        json={"actualMinutes": 45, "driverId": "L01"},
    )
    charges = [c for c in mock_event_logs.billing_charges if c["lessonId"] == lesson_id]
    assert len(charges) == 1
    assert charges[0]["chargePaise"] == 45000


def test_reschedule_conflict_preserves_original_booking(client, demo_date):
    # Create another booking at 09:00 on V02 / I02
    client.post(
        "/api/v1/operations/bookings",
        headers=auth_headers("U-STAFF"),
        json={
            "learnerId": "L04",
            "enrollmentId": "E04",
            "kind": "road",
            "start": f"{demo_date}T09:00:00+05:30",
            "end": f"{demo_date}T09:45:00+05:30",
            "vehicleId": "V02",
            "instructorId": "I02",
        },
    )
    # Attempt to move B12 into occupied 09:00 slot
    bad = client.patch(
        "/api/v1/operations/lessons/B12/reschedule",
        headers=auth_headers("U-STAFF"),
        json={
            "start": f"{demo_date}T09:00:00+05:30",
            "end": f"{demo_date}T09:45:00+05:30",
            "vehicleId": "V02",
            "instructorId": "I02",
        },
    )
    assert bad.status_code == 409

    # Confirm B12 stayed at 07:00 on V07
    b12 = client.get("/api/v1/operations/lessons/B12", headers=auth_headers("U-STAFF")).json()
    assert "T07:00:00" in b12["start"]
    assert b12["vehicleId"] == "V07"
