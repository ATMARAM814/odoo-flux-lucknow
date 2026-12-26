from datetime import date, timedelta


def test_maintenance_blocks_and_restores_vehicle(client, auth_headers):
    mech = auth_headers("mechanic@firstgear.in")

    # Start maintenance on V06 -> must block V06 from /vehicles/available
    created = client.post(
        "/api/v1/support/maintenance",
        headers=mech,
        json={
            "vehicleId": "V06",
            "maintenanceType": "scheduled_service",
            "title": "Brake & clutch pad service",
            "status": "in_progress",
            "scheduledDate": date.today().isoformat(),
            "nextServiceDate": (date.today() + timedelta(days=90)).isoformat(),
            "costPaise": 350000,
            "downtimeHours": 6.5,
            "technicianName": "Manoj Patil",
        },
    )
    assert created.status_code == 201
    mid = created.json()["id"]

    avail = {v["id"] for v in client.get("/api/v1/support/vehicles/available?vehicleType=car").json()}
    assert "V06" not in avail

    # Complete maintenance -> restores V06 availability
    done = client.patch(
        f"/api/v1/support/maintenance/{mid}",
        headers=mech,
        json={"status": "completed", "restoreVehicle": True},
    )
    assert done.status_code == 200
    assert done.json()["status"] == "completed"

    avail_after = {v["id"] for v in client.get("/api/v1/support/vehicles/available?vehicleType=car").json()}
    assert "V06" in avail_after
