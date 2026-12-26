def test_readiness_threshold_and_summary_api(client, auth_headers):
    rahul = auth_headers("rahul@firstgear.in")
    staff = auth_headers("staff@firstgear.in")
    correct = {"Q01": 1, "Q02": 1, "Q03": 1, "Q04": 0, "Q05": 1, "Q06": 1, "Q07": 1, "Q08": 2, "Q09": 1, "Q10": 1}

    # Submit 70%
    ans_7 = {**correct, "Q08": 0, "Q09": 0, "Q10": 0}
    client.post("/api/v1/support/mock-tests/submit", headers=rahul, json={"answers": ans_7})

    s1 = client.get("/api/v1/support/summary/L01").json()
    assert s1["ready"] is False
    assert s1["mockBestPercent"] == 70
    assert s1["thresholdPercent"] == 80
    # Practical skills come from Rutraj's mock adapter
    assert "reverseParking" in s1["skills"]

    # Staff lowers threshold to 70% -> Rahul becomes ready
    t = client.patch("/api/v1/support/readiness/threshold", headers=staff, json={"thresholdPercent": 70})
    assert t.status_code == 200
    s2 = client.get("/api/v1/support/summary/L01").json()
    assert s2["ready"] is True
