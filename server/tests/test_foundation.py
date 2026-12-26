def test_health_and_auth_roles(client, auth_headers):
    h = client.get("/api/v1/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"
    assert h.json()["timezone"] == "Asia/Kolkata"

    # Demo accounts seeded
    demos = client.get("/api/v1/auth/demo-accounts")
    assert demos.status_code == 200
    roles = {d["role"] for d in demos.json()}
    assert roles == {"admin", "staff", "instructor", "learner", "parent", "mechanic"}

    # Login & /me
    me = client.get("/api/v1/auth/me", headers=auth_headers("admin@firstgear.in"))
    assert me.status_code == 200
    assert me.json()["role"] == "admin"

    # Unauthorized returns unified {code, message}
    bad = client.get("/api/v1/auth/me")
    assert bad.status_code == 401
    assert "code" in bad.json() and "message" in bad.json()

    # All 3 real module routers mounted
    assert client.get("/api/v1/office/courses", headers=auth_headers("admin@firstgear.in")).status_code == 200
    assert client.get("/api/v1/operations/instructors").status_code in (200, 401)
    assert client.get("/api/v1/support/vehicles", headers=auth_headers("admin@firstgear.in")).status_code == 200
