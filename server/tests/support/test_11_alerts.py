def test_alerts_dedupe_privacy_and_cancellation(client, auth_headers):
    rahul = auth_headers("rahul@firstgear.in")
    priya = auth_headers("priya@firstgear.in")

    # Create alert for Rahul twice with same dedupeKey -> stored once & updated
    a1 = client.post(
        "/api/v1/support/alerts",
        json={
            "dedupeKey": "lesson:B12:reminder",
            "learnerId": "L01",
            "notificationType": "upcoming_lesson",
            "title": "Lesson B12 Reminder",
            "text": "Your lesson B12 is tomorrow at 07:00.",
        },
    )
    assert a1.status_code == 201
    a2 = client.post(
        "/api/v1/support/alerts",
        json={
            "dedupeKey": "lesson:B12:reminder",
            "learnerId": "L01",
            "notificationType": "upcoming_lesson",
            "title": "Lesson B12 Reminder",
            "text": "Your lesson B12 is tomorrow at 07:00 in V02.",
        },
    )
    assert a2.status_code == 201
    assert a2.json()["id"] == a1.json()["id"]

    # Rahul sees exactly one alert with updated text
    rahul_alerts = client.get("/api/v1/support/alerts", headers=rahul).json()
    b12 = [x for x in rahul_alerts if x["dedupeKey"] == "lesson:B12:reminder"]
    assert len(b12) == 1
    assert "V02" in b12[0]["message"]

    # Priya CANNOT see Rahul's alert
    priya_alerts = client.get("/api/v1/support/alerts", headers=priya).json()
    assert not any(x["dedupeKey"] == "lesson:B12:reminder" for x in priya_alerts)

    # Mark read works & reduces unread count
    unread_before = client.get("/api/v1/support/alerts/unread-count", headers=rahul).json()["unreadCount"]
    assert unread_before >= 1
    client.patch(f"/api/v1/support/alerts/{a1.json()['id']}/read", headers=rahul)
    unread_after = client.get("/api/v1/support/alerts/unread-count", headers=rahul).json()["unreadCount"]
    assert unread_after == unread_before - 1

    # Cancel by dedupeKey hides it
    cancelled = client.delete("/api/v1/support/alerts/lesson:B12:reminder")
    assert cancelled.status_code == 200
    assert cancelled.json()["cancelled"] is True
    after_cancel = client.get("/api/v1/support/alerts", headers=rahul).json()
    assert not any(x["dedupeKey"] == "lesson:B12:reminder" for x in after_cancel)
