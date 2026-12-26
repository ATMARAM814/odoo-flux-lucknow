import io
from datetime import date, timedelta


def test_documents_expiry_upload_and_reminders(client, auth_headers):
    admin = auth_headers("admin@firstgear.in")

    # Create an expiring-soon insurance doc -> should auto-generate alert
    soon = (date.today() + timedelta(days=5)).isoformat()
    res = client.post(
        "/api/v1/support/documents",
        headers=admin,
        json={
            "vehicleId": "S01",
            "docType": "insurance",
            "title": "Activa Insurance Renewal Test",
            "documentNumber": "INS-TEST-01",
            "expiryDate": soon,
        },
    )
    assert res.status_code == 201
    doc = res.json()
    assert doc["expiryState"] == "expiring_soon"
    assert doc["daysUntilExpiry"] == 5

    # Upload synthetic file
    up = client.post(
        "/api/v1/support/documents/upload",
        headers=admin,
        data={
            "vehicleId": "V07",
            "docType": "puc",
            "title": "Swift V07 PUC Certificate",
            "documentNumber": "PUC-V07-2026",
            "expiryDate": (date.today() - timedelta(days=2)).isoformat(),
        },
        files={"file": ("puc_v07.txt", io.BytesIO(b"SYNTHETIC PUC OK"), "text/plain")},
    )
    assert up.status_code == 201
    up_doc = up.json()
    assert up_doc["expiryState"] == "expired"
    assert up_doc["fileName"] == "puc_v07.txt"

    # Verify status update
    ver = client.patch(
        f"/api/v1/support/documents/{up_doc['id']}",
        headers=admin,
        json={"verificationStatus": "verified"},
    )
    assert ver.status_code == 200
    assert ver.json()["verificationStatus"] == "verified"

    # Filter expired
    exp = client.get("/api/v1/support/documents?expiryState=expired", headers=admin)
    assert exp.status_code == 200
    assert any(d["id"] == up_doc["id"] for d in exp.json())

    # Learner forbidden
    learner = auth_headers("rahul@firstgear.in")
    assert client.get("/api/v1/support/documents", headers=learner).status_code == 403
