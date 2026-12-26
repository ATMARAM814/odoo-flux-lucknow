def test_mock_test_7_of_10_then_8_of_10(client, auth_headers):
    rahul = auth_headers("rahul@firstgear.in")

    qs = client.get("/api/v1/support/mock-tests/questions", headers=rahul).json()
    assert len(qs) == 10

    # Correct indices matching seeded Q01..Q10
    correct = {"Q01": 1, "Q02": 1, "Q03": 1, "Q04": 0, "Q05": 1, "Q06": 1, "Q07": 1, "Q08": 2, "Q09": 1, "Q10": 1}

    # Attempt 1: 7/10 (70% -> not ready)
    ans_7 = {**correct, "Q08": 0, "Q09": 0, "Q10": 0}
    r1 = client.post("/api/v1/support/mock-tests/submit", headers=rahul, json={"answers": ans_7})
    assert r1.status_code == 201
    assert r1.json()["scorePercent"] == 70
    assert r1.json()["passedThreshold"] is False

    # Attempt 2: 8/10 (80% -> ready)
    ans_8 = {**correct, "Q09": 0, "Q10": 0}
    r2 = client.post("/api/v1/support/mock-tests/submit", headers=rahul, json={"answers": ans_8})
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
