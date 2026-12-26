"""Tests for double-booking, concurrent bookings, adjacent slots, and learner privacy."""
from concurrent.futures import ThreadPoolExecutor
from tests.operations.conftest import auth_headers


def test_double_booking_prevented_and_adjacent_allowed(client, demo_date):
    # B12 occupies 07:00-07:45 with I02 & V07
    overlap = client.post(
        "/api/v1/operations/bookings",
        headers=auth_headers("U-STAFF"),
        json={
            "learnerId": "L04",
            "enrollmentId": "E04",
            "kind": "road",
            "start": f"{demo_date}T07:15:00+05:30",
            "end": f"{demo_date}T08:00:00+05:30",
            "vehicleId": "V07",
            "instructorId": "I02",
        },
    )
    assert overlap.status_code == 409
    assert overlap.json()["code"] == "BOOKING_CONFLICT"

    # Adjacent slot 07:45-08:30 with same V07 and I02 MUST succeed
    adjacent = client.post(
        "/api/v1/operations/bookings",
        headers=auth_headers("U-STAFF"),
        json={
            "learnerId": "L04",
            "enrollmentId": "E04",
            "kind": "road",
            "start": f"{demo_date}T07:45:00+05:30",
            "end": f"{demo_date}T08:30:00+05:30",
            "vehicleId": "V07",
            "instructorId": "I02",
        },
    )
    assert adjacent.status_code == 201


def test_concurrent_booking_requests_only_one_wins(client, demo_date):
    payload_a = {
        "learnerId": "L04",
        "enrollmentId": "E04",
        "kind": "road",
        "start": f"{demo_date}T10:00:00+05:30",
        "end": f"{demo_date}T10:45:00+05:30",
        "vehicleId": "V02",
        "instructorId": "I02",
    }
    payload_b = {
        "learnerId": "L05",
        "enrollmentId": None,
        "kind": "trial",
        "vehicleType": "car",
        "start": f"{demo_date}T10:00:00+05:30",
        "end": f"{demo_date}T10:45:00+05:30",
        "vehicleId": "V02",
        "instructorId": "I02",
    }

    def _post(p):
        return client.post("/api/v1/operations/bookings", headers=auth_headers("U-STAFF"), json=p).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_post, [payload_a, payload_b]))

    assert sorted(results) == [201, 409]


def test_learner_cannot_access_other_learner_lessons(client):
    resp = client.get("/api/v1/operations/lessons?learnerId=L02", headers=auth_headers("U-L01"))
    assert resp.status_code == 403
