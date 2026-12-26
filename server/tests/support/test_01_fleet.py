def test_fleet_seeded_18_vehicles_and_availability(client, auth_headers):
    admin = auth_headers("admin@firstgear.in")

    res = client.get("/api/v1/support/vehicles", headers=admin)
    assert res.status_code == 200
    vehicles = res.json()
    assert len(vehicles) == 18
    cars = [v for v in vehicles if v["vehicleType"] == "car"]
    scooters = [v for v in vehicles if v["vehicleType"] == "scooter"]
    assert len(cars) == 12
    assert len(scooters) == 6
    assert all(c["dualControl"] for c in cars)

    # Stats endpoint
    stats = client.get("/api/v1/support/vehicles/stats", headers=admin)
    assert stats.status_code == 200
    assert stats.json()["total"] == 18
    assert stats.json()["underMaintenance"] == 1  # V03 seeded under maintenance

    # Availability endpoint excludes V03 (under maintenance) and V11 (in_use)
    avail = client.get("/api/v1/support/vehicles/available?vehicleType=car")
    assert avail.status_code == 200
    avail_ids = {v["id"] for v in avail.json()}
    assert "V02" in avail_ids
    assert "V03" not in avail_ids
    assert "V11" not in avail_ids


def test_fleet_crud_and_role_guards(client, auth_headers):
    admin = auth_headers("admin@firstgear.in")
    learner = auth_headers("rahul@firstgear.in")

    # Learner cannot create vehicles
    forbidden = client.post(
        "/api/v1/support/vehicles",
        headers=learner,
        json={
            "id": "V99",
            "registrationNumber": "MH-12-FG-9999",
            "vehicleType": "car",
            "manufacturer": "Tata",
            "model": "Nexon",
        },
    )
    assert forbidden.status_code == 403

    # Admin creates a vehicle
    created = client.post(
        "/api/v1/support/vehicles",
        headers=admin,
        json={
            "id": "V99",
            "registrationNumber": "MH-12-FG-9999",
            "vehicleType": "car",
            "manufacturer": "Tata",
            "model": "Nexon",
            "dualControl": True,
            "condition": "excellent",
        },
    )
    assert created.status_code == 201
    assert created.json()["id"] == "V99"

    # Duplicate ID rejected with 409
    dup = client.post(
        "/api/v1/support/vehicles",
        headers=admin,
        json={
            "id": "V99",
            "registrationNumber": "MH-12-FG-8888",
            "vehicleType": "car",
            "manufacturer": "Tata",
            "model": "Nexon",
        },
    )
    assert dup.status_code == 409

    # Detail includes Rutraj's mock bookings for V07
    detail = client.get("/api/v1/support/vehicles/V07", headers=admin)
    assert detail.status_code == 200
    assert any(b["id"] == "B12" for b in detail.json()["bookings"])

    # Update status to inactive removes it from availability
    upd = client.patch(
        "/api/v1/support/vehicles/V99",
        headers=admin,
        json={"status": "inactive"},
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "inactive"
    avail_ids = {v["id"] for v in client.get("/api/v1/support/vehicles/available").json()}
    assert "V99" not in avail_ids

    # Delete
    deleted = client.delete("/api/v1/support/vehicles/V99", headers=admin)
    assert deleted.status_code == 204
