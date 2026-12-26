def test_breakdown_reassignment_idempotency_and_repair_restore(client, auth_headers):
    instructor = auth_headers("instructor@firstgear.in")
    mech = auth_headers("mechanic@firstgear.in")
    rahul = auth_headers("rahul@firstgear.in")

    # Report V07 breakdown with stable Idempotency-Key
    r1 = client.post(
        "/api/v1/support/breakdowns",
        headers={**instructor, "Idempotency-Key": "DSP-CAR7-TEST"},
        json={
            "vehicleId": "V07",
            "location": "Baner Road, Pune",
            "description": "Car 7 won't start at 06:15 AM",
            "severity": "critical",
        },
    )
    assert r1.status_code == 201
    data = r1.json()
    assert data["disruptionId"] == "DSP-CAR7-TEST"
    assert data["idempotentReplay"] is False
    assert data["disruptionSyncStatus"] == "synced"
    # Mock moves B12 -> V02 and puts B15 in needs_rebooking
    assert any(l["lessonId"] == "B12" and l["newVehicleId"] == "V02" for l in data["reassignedLessons"])
    assert any(l["lessonId"] == "B15" for l in data["needsRebookingLessons"])

    # V07 immediately removed from available vehicles
    avail = {v["id"] for v in client.get("/api/v1/support/vehicles/available?vehicleType=car").json()}
    assert "V07" not in avail

    # Safe retry with same Idempotency-Key returns same record without duplicating
    r2 = client.post(
        "/api/v1/support/breakdowns",
        headers={**instructor, "Idempotency-Key": "DSP-CAR7-TEST"},
        json={
            "vehicleId": "V07",
            "location": "Baner Road, Pune",
            "description": "Car 7 won't start at 06:15 AM",
        },
    )
    assert r2.status_code == 201
    assert r2.json()["id"] == data["id"]
    assert r2.json()["idempotentReplay"] is True

    # Repair & restore availability
    rep = client.patch(
        f"/api/v1/support/breakdowns/{data['id']}",
        headers=mech,
        json={"repairStatus": "repaired", "repairNotes": "Replaced starter battery", "restoreVehicle": True},
    )
    assert rep.status_code == 200
    avail_after = {v["id"] for v in client.get("/api/v1/support/vehicles/available?vehicleType=car").json()}
    assert "V07" in avail_after

    # Repeated breakdown stats work
    stats = client.get("/api/v1/support/breakdowns/stats", headers=mech)
    assert stats.status_code == 200
    assert any(s["vehicleId"] == "V07" and s["breakdownCount"] == 1 for s in stats.json())

    # Learner cannot report breakdowns
    assert client.post(
        "/api/v1/support/breakdowns",
        headers=rahul,
        json={"vehicleId": "V01", "location": "x", "description": "y"},
    ).status_code == 403
