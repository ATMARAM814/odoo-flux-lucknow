from datetime import date


def test_fuel_cost_calculations_and_fleet_costs_api(client, auth_headers):
    staff = auth_headers("staff@firstgear.in")

    # Auto-calculate totalCostPaise from quantityLitres * unitPricePaise
    r1 = client.post(
        "/api/v1/support/fuel-logs",
        headers=staff,
        json={
            "vehicleId": "V07",
            "expenseCategory": "fuel",
            "entryDate": date.today().isoformat(),
            "fuelType": "petrol",
            "quantityLitres": 20,
            "unitPricePaise": 10500,  # ₹105/L
            "odometerKm": 48200,
        },
    )
    assert r1.status_code == 201
    assert r1.json()["totalCostPaise"] == 210000  # ₹2,100

    # Other expense
    r2 = client.post(
        "/api/v1/support/fuel-logs",
        headers=staff,
        json={
            "vehicleId": "V07",
            "expenseCategory": "wash",
            "entryDate": date.today().isoformat(),
            "totalCostPaise": 35000,
        },
    )
    assert r2.status_code == 201

    # Negative rejected
    bad = client.post(
        "/api/v1/support/fuel-logs",
        headers=staff,
        json={
            "vehicleId": "V07",
            "expenseCategory": "fuel",
            "entryDate": date.today().isoformat(),
            "totalCostPaise": -100,
        },
    )
    assert bad.status_code == 422

    # Fleet costs integration endpoint
    costs = client.get("/api/v1/support/fleet-costs")
    assert costs.status_code == 200
    v07 = next(r for r in costs.json() if r["vehicleId"] == "V07")
    assert v07["fuelPaise"] >= 210000
    assert v07["otherPaise"] >= 35000
