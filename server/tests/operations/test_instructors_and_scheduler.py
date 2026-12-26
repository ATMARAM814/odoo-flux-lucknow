"""Tests for Module 1 (Instructors, Shifts, Leave) & Module 2 (Smart Scheduling)."""
from tests.operations.conftest import auth_headers


def test_seeded_ten_instructors(client):
    resp = client.get("/api/v1/operations/instructors", headers=auth_headers("U-STAFF"))
    assert resp.status_code == 200
    data = resp.json()
    assert len(data) == 10
    ids = {i["id"] for i in data}
    assert "I01" in ids and "I10" in ids
    i02 = next(i for i in data if i["id"] == "I02")
    assert i02["hourlyRatePaise"] == 20000
    assert i02["completedLessons"] == 11
    assert i02["assignedLessons"] == 1


def test_instructor_gender_and_vehicle_filtering(client, demo_date):
    resp = client.get(
        f"/api/v1/operations/slots?date={demo_date}&vehicleType=scooter&durationMin=30&preferredGender=female",
        headers=auth_headers("U-L02"),
    )
    assert resp.status_code == 200
    slots = resp.json()
    assert len(slots) > 0
    for s in slots:
        assert s["instructorGender"] == "female"
        assert s["vehicleId"].startswith("S")


def test_sick_instructor_and_maintenance_vehicle_excluded_from_slots(client, demo_date):
    resp = client.get(
        f"/api/v1/operations/slots?date={demo_date}&vehicleType=car&durationMin=45",
        headers=auth_headers("U-STAFF"),
    )
    assert resp.status_code == 200
    slots = resp.json()
    assert all(s["instructorId"] != "I01" for s in slots)
    assert all(s["vehicleId"] != "V03" for s in slots)


def test_invalid_operating_hours_rejected(client, demo_date):
    # 19:30 car lesson ends at 20:15 -> outside 06:00-20:00
    resp = client.post(
        "/api/v1/operations/bookings",
        headers=auth_headers("U-STAFF"),
        json={
            "learnerId": "L04",
            "enrollmentId": "E04",
            "kind": "road",
            "start": f"{demo_date}T19:30:00+05:30",
            "end": f"{demo_date}T20:15:00+05:30",
            "vehicleId": "V02",
            "instructorId": "I04",
        },
    )
    assert resp.status_code == 422
    assert resp.json()["code"] == "OUTSIDE_OPERATING_HOURS"


def test_booking_with_sick_instructor_or_maintenance_vehicle_fails_with_alternatives(client, demo_date):
    resp_ins = client.post(
        "/api/v1/operations/bookings",
        headers=auth_headers("U-STAFF"),
        json={
            "learnerId": "L04",
            "enrollmentId": "E04",
            "kind": "road",
            "start": f"{demo_date}T09:00:00+05:30",
            "end": f"{demo_date}T09:45:00+05:30",
            "vehicleId": "V02",
            "instructorId": "I01",
        },
    )
    assert resp_ins.status_code == 409
    assert resp_ins.json()["code"] == "INSTRUCTOR_ON_LEAVE"
    assert len(resp_ins.json()["details"]["alternatives"]) > 0

    resp_veh = client.post(
        "/api/v1/operations/bookings",
        headers=auth_headers("U-STAFF"),
        json={
            "learnerId": "L04",
            "enrollmentId": "E04",
            "kind": "road",
            "start": f"{demo_date}T09:00:00+05:30",
            "end": f"{demo_date}T09:45:00+05:30",
            "vehicleId": "V03",
            "instructorId": "I02",
        },
    )
    assert resp_veh.status_code == 409
    assert resp_veh.json()["code"] == "VEHICLE_UNAVAILABLE"
