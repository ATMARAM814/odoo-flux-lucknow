from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def test_traffic_fine_driver_lookup_and_manual_review(client, auth_headers):
    staff = auth_headers("staff@firstgear.in")
    d = date.today() + timedelta(days=1)

    # Known driving log: V07, D - 5 days at 07:15 -> matches Rahul (L01) + Ramesh (I02)
    matched_dt = (datetime(d.year, d.month, d.day, 7, 15, tzinfo=IST) - timedelta(days=5)).isoformat()
    r1 = client.post(
        "/api/v1/support/fines",
        headers=staff,
        json={
            "vehicleId": "V07",
            "fineDatetime": matched_dt,
            "reason": "Red light jump — Baner Chowk",
            "amountPaise": 100000,
            "referenceNumber": "CHALLAN-PN-001",
        },
    )
    assert r1.status_code == 201
    f1 = r1.json()
    assert f1["driverLookupStatus"] == "matched"
    assert f1["actualDriverId"] == "L01"
    assert f1["matchedInstructorId"] == "I02"
    assert f1["needsManualReview"] is False

    # Unknown driving log (outside lesson hours) -> flagged for manual review
    unknown_dt = datetime(d.year, d.month, d.day, 23, 30, tzinfo=IST).isoformat()
    r2 = client.post(
        "/api/v1/support/fines",
        headers=staff,
        json={
            "vehicleId": "V07",
            "fineDatetime": unknown_dt,
            "reason": "No-parking zone",
            "amountPaise": 50000,
            "referenceNumber": "CHALLAN-PN-002",
        },
    )
    assert r2.status_code == 201
    f2 = r2.json()
    assert f2["driverLookupStatus"] == "unknown"
    assert f2["actualDriverId"] is None
    assert f2["needsManualReview"] is True

    # Mark paid
    paid = client.patch(
        f"/api/v1/support/fines/{f1['id']}",
        headers=staff,
        json={"status": "paid"},
    )
    assert paid.status_code == 200
    assert paid.json()["status"] == "paid"
