from datetime import date
from app.features.support.routers.licences import compute_ll_dates


def test_ll_calendar_rules_jan_1_to_jan_31_and_july_1():
    issue = date(2026, 1, 1)
    eligible, expiry, _state = compute_ll_dates(issue, None)
    assert eligible == date(2026, 1, 31)
    assert expiry == date(2026, 7, 1)


def test_licence_privacy_and_recorded_expiry(client, auth_headers):
    rahul = auth_headers("rahul@firstgear.in")
    parent = auth_headers("parent@firstgear.in")
    staff = auth_headers("staff@firstgear.in")

    # Rahul & linked Parent P01 can view L01
    assert client.get("/api/v1/support/licences/L01", headers=rahul).status_code == 200
    assert client.get("/api/v1/support/licences/L01", headers=parent).status_code == 200

    # Rahul & P01 CANNOT view L02 (Priya)
    assert client.get("/api/v1/support/licences/L02", headers=rahul).status_code == 403
    assert client.get("/api/v1/support/licences/L02", headers=parent).status_code == 403

    # Staff creates existing LL holder case with explicit recorded expiry override
    res = client.post(
        "/api/v1/support/licences",
        headers=staff,
        json={
            "learnerId": "L03",
            "stage": "ll_issued",
            "isExistingLlHolder": True,
            "llNumber": "MH12-LL-2026-00999",
            "llIssueDate": "2026-01-01",
            "llRecordedExpiryDate": "2026-06-15",
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["earliestTestDate"] == "2026-01-31"
    assert data["effectiveExpiryDate"] == "2026-06-15"
