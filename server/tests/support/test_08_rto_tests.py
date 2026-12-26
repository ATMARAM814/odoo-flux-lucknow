from datetime import date, timedelta


def test_rto_eligibility_conflict_and_attempt_history(client, auth_headers):
    staff = auth_headers("staff@firstgear.in")

    # Set L01 LL issue date to 2026-01-01 (eligible 2026-01-31, expiry 2026-07-01)
    upd = client.patch(
        "/api/v1/support/licences/L01",
        headers=staff,
        json={"llIssueDate": "2026-01-01", "llRecordedExpiryDate": None},
    )
    assert upd.status_code == 200

    # Reject 2026-01-30 (too early — 29 days)
    early = client.post(
        "/api/v1/support/rto-tests/schedule",
        headers=staff,
        json={"learnerId": "L01", "testDate": "2026-01-30", "testTime": "10:00"},
    )
    assert early.status_code == 422
    assert early.json()["code"] == "LL_WAITING_PERIOD"

    # Reject 2026-07-02 (after expiry)
    late = client.post(
        "/api/v1/support/rto-tests/schedule",
        headers=staff,
        json={"learnerId": "L01", "testDate": "2026-07-02", "testTime": "10:00"},
    )
    assert late.status_code == 422
    assert late.json()["code"] == "LL_EXPIRED"

    # Now set L01 LL issue date to 35 days before demo morning D to test busy practised car conflict
    d = date.today() + timedelta(days=1)
    client.patch(
        "/api/v1/support/licences/L01",
        headers=staff,
        json={"llIssueDate": (d - timedelta(days=35)).isoformat(), "llRecordedExpiryDate": None},
    )
    busy_date = (d + timedelta(days=5)).isoformat()
    conflict = client.post(
        "/api/v1/support/rto-tests/schedule",
        headers=staff,
        json={"learnerId": "L01", "testDate": busy_date, "testTime": "10:00"},
    )
    assert conflict.status_code == 200
    assert conflict.json()["confirmed"] is False
    assert conflict.json()["conflict"] is True
    assert len(conflict.json()["alternatives"]) >= 1

    # Valid schedule attempt 1 -> fail -> schedule attempt 2 -> pass (preserved as 2nd-attempt pass)
    ok1 = client.post(
        "/api/v1/support/rto-tests/schedule",
        headers=staff,
        json={"learnerId": "L01", "testDate": (d + timedelta(days=10)).isoformat(), "testTime": "10:00", "rtoReference": "RTO-1"},
    )
    assert ok1.status_code == 200
    assert ok1.json()["confirmed"] is True
    a1_id = ok1.json()["attempt"]["id"]

    fail1 = client.patch(
        f"/api/v1/support/rto-tests/{a1_id}/result",
        headers=staff,
        json={"result": "failed", "examinerNotes": "Hill start rollback"},
    )
    assert fail1.status_code == 200
    assert fail1.json()["recommendedExtraLessons"] == 3

    ok2 = client.post(
        "/api/v1/support/rto-tests/schedule",
        headers=staff,
        json={"learnerId": "L01", "testDate": (d + timedelta(days=20)).isoformat(), "testTime": "11:00", "rtoReference": "RTO-2"},
    )
    assert ok2.status_code == 200
    a2_id = ok2.json()["attempt"]["id"]
    pass2 = client.patch(
        f"/api/v1/support/rto-tests/{a2_id}/result",
        headers=staff,
        json={"result": "passed"},
    )
    assert pass2.status_code == 200

    # Integration endpoint exposes both attempts accurately
    attempts = client.get("/api/v1/support/attempts?learnerId=L01").json()
    by_no = {a["attemptNo"]: a["result"] for a in attempts}
    assert by_no[1] == "failed"
    assert by_no[2] == "passed"
