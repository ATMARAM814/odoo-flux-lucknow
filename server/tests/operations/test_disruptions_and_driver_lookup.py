"""Tests for Module 9 (Disruptions, Idempotency, No Replacement, RTO Conflict) & Module 10 (Driver Lookup)."""
from app.features.operations.adapters import MOCK_VEHICLES, mock_event_logs
from tests.operations.conftest import auth_headers


def test_vehicle_breakdown_reassigns_b12_once_and_notifies(client, demo_date):
    payload = {
        "disruptionType": "vehicle_breakdown",
        "targetId": "V07",
        "start": f"{demo_date}T06:15:00+05:30",
        "end": f"{demo_date}T10:00:00+05:30",
        "reason": "Car 7 will not start",
        "idempotencyKey": "break-v07-demo",
    }
    r1 = client.post("/api/v1/operations/disruptions/reassign", headers=auth_headers("U-STAFF"), json=payload)
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["affectedCount"] == 1
    assert len(d1["reassigned"]) == 1
    assert d1["reassigned"][0]["lessonId"] == "B12"
    assert d1["reassigned"][0]["toVehicleId"] != "V07"
    assert d1["creditDeducted"] is False

    # Replay with same idempotency key -> no duplicate reassignment
    r2 = client.post("/api/v1/operations/disruptions/reassign", headers=auth_headers("U-STAFF"), json=payload)
    assert r2.status_code == 200
    assert r2.json()["idempotentReplay"] is True

    # Rahul was notified
    assert any(a.get("learnerId") == "L01" for a in mock_event_logs.alerts)


def test_breakdown_with_no_available_replacement_queues_for_rebooking(client, demo_date):
    # Mark all cars except V07 unavailable
    for vid, v in MOCK_VEHICLES.items():
        if v["vehicleType"] == "car" and vid != "V07":
            v["status"] = "maintenance"

    r = client.post(
        "/api/v1/operations/disruptions/reassign",
        headers=auth_headers("U-STAFF"),
        json={
            "disruptionType": "vehicle_breakdown",
            "targetId": "V07",
            "start": f"{demo_date}T06:15:00+05:30",
            "end": f"{demo_date}T10:00:00+05:30",
            "reason": "All fleet cars busy",
            "idempotencyKey": "break-v07-none",
        },
    )
    assert r.status_code == 200
    assert len(r.json()["needsRebooking"]) == 1
    b12 = client.get("/api/v1/operations/lessons/B12", headers=auth_headers("U-STAFF")).json()
    assert b12["status"] == "needs_rebooking"
    assert b12["consumed"] is False


def test_driver_lookup_exact_and_unresolved(client, demo_date):
    # Inside B12 (07:00-07:45 on V07)
    hit = client.get(
        f"/api/v1/operations/driver-lookup?vehicleId=V07&timestamp={demo_date}T07:15:00%2B05:30",
        headers=auth_headers("U-STAFF"),
    )
    assert hit.status_code == 200
    assert hit.json()["status"] == "matched"
    assert hit.json()["learnerId"] == "L01"
    assert hit.json()["instructorId"] == "I02"

    # Outside lesson hours -> unresolved
    miss = client.get(
        f"/api/v1/operations/driver-lookup?vehicleId=V07&timestamp={demo_date}T15:00:00%2B05:30",
        headers=auth_headers("U-STAFF"),
    )
    assert miss.status_code == 200
    assert miss.json()["status"] == "unresolved"
