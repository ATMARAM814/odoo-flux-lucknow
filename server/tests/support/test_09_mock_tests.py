from datetime import date


def test_mock_test_7_of_10_then_8_of_10(client, auth_headers):
    staff = auth_headers("staff@firstgear.in")
    rahul = auth_headers("rahul@firstgear.in")

    # Locked until office staff schedules & starts an exam
    assert client.get("/api/v1/support/mock-tests/questions", headers=rahul).status_code == 403
    correct = {"Q01": 1, "Q02": 1, "Q03": 1, "Q04": 0, "Q05": 1, "Q06": 1, "Q07": 1, "Q08": 2, "Q09": 1, "Q10": 1}
    assert client.post("/api/v1/support/mock-tests/submit", headers=rahul, json={"answers": correct}).status_code == 403

    # Schedule exam 1 (still locked until started)
    s1 = client.post(
        "/api/v1/support/mock-tests/scheduled",
        headers=staff,
        json={"learnerId": "L01", "testType": "mcq", "scheduledDate": date.today().isoformat()},
    )
    assert s1.status_code == 201
    test1_id = s1.json()["id"]
    assert client.get(f"/api/v1/support/mock-tests/questions?scheduledTestId={test1_id}", headers=rahul).status_code == 403

    # Staff starts exam 1 -> unlocked
    assert client.post(f"/api/v1/support/mock-tests/scheduled/{test1_id}/start", headers=staff).status_code == 200
    qs = client.get(f"/api/v1/support/mock-tests/questions?scheduledTestId={test1_id}", headers=rahul).json()
    assert len(qs) == 10

    # Attempt 1: 7/10 (70% -> not ready)
    ans_7 = {**correct, "Q08": 0, "Q09": 0, "Q10": 0}
    r1 = client.post(
        "/api/v1/support/mock-tests/submit",
        headers=rahul,
        json={"answers": ans_7, "scheduledTestId": test1_id},
    )
    assert r1.status_code == 201
    assert r1.json()["scorePercent"] == 70
    assert r1.json()["passedThreshold"] is False

    # Cannot submit the same scheduled exam twice
    assert client.post(
        "/api/v1/support/mock-tests/submit",
        headers=rahul,
        json={"answers": ans_7, "scheduledTestId": test1_id},
    ).status_code == 409

    # Schedule & start exam 2 for retest
    s2 = client.post(
        "/api/v1/support/mock-tests/scheduled",
        headers=staff,
        json={"learnerId": "L01", "testType": "mcq", "scheduledDate": date.today().isoformat()},
    )
    assert s2.status_code == 201
    test2_id = s2.json()["id"]
    assert client.post(f"/api/v1/support/mock-tests/scheduled/{test2_id}/start", headers=staff).status_code == 200

    # Attempt 2: 8/10 (80% -> ready)
    ans_8 = {**correct, "Q09": 0, "Q10": 0}
    r2 = client.post(
        "/api/v1/support/mock-tests/submit",
        headers=rahul,
        json={"answers": ans_8, "scheduledTestId": test2_id},
    )
    assert r2.status_code == 201
    assert r2.json()["scorePercent"] == 80
    assert r2.json()["passedThreshold"] is True

    # Both attempts remain visible
    hist = client.get("/api/v1/support/mock-tests/attempts/L01", headers=rahul).json()
    assert hist["totalAttempts"] == 2
    assert hist["bestScorePercent"] == 80

    # Priya cannot read Rahul's attempts
    priya = auth_headers("priya@firstgear.in")
    assert client.get("/api/v1/support/mock-tests/attempts/L01", headers=priya).status_code == 403
