from __future__ import annotations

from datetime import date, timedelta
from conftest import ADMIN, LEARNER_L01, LEARNER_L02, MECHANIC, PARENT_P01, STAFF


def test_health_and_auth_enforcement(client):
    assert client.get("/api/v1/office/health").status_code == 200
    assert client.get("/api/v1/office/learners").status_code == 401
    assert client.get("/api/v1/office/learners", headers=MECHANIC).status_code == 403


def test_seeded_courses_and_price_snapshot_immutability(client):
    resp = client.get("/api/v1/office/courses", headers=STAFF)
    assert resp.status_code == 200
    courses = {c["code"]: c for c in resp.json()}
    assert set(courses.keys()) >= {"TWO", "CAR", "CAR_PLUS", "REFRESH"}
    assert courses["TWO"]["pricePaise"] == 350000
    assert courses["TWO"]["includedLessons"] == 10
    assert courses["TWO"]["durationMin"] == 30
    assert courses["CAR"]["pricePaise"] == 750000
    assert courses["CAR"]["includedLessons"] == 20
    assert courses["CAR"]["simulatorCount"] == 4
    assert courses["CAR_PLUS"]["pricePaise"] == 1050000
    assert courses["CAR_PLUS"]["includesLicenceAssistance"] is True
    assert courses["REFRESH"]["pricePaise"] == 70000
    assert courses["REFRESH"]["requiresExistingLicence"] is True

    # Edit CAR_PLUS price to ₹12,000
    upd = client.patch("/api/v1/office/courses/CAR_PLUS", json={"pricePaise": 1200000}, headers=ADMIN)
    assert upd.status_code == 200
    assert upd.json()["pricePaise"] == 1200000

    # Existing enrollment E01 must preserve original ₹10,500 snapshot!
    e01 = client.get("/api/v1/office/enrollments/E01", headers=STAFF)
    assert e01.status_code == 200
    assert e01.json()["pricePaise"] == 1050000


def test_enquiry_duplicate_warning_trial_and_conversion(client):
    # Create enquiry with duplicate phone number (Rahul's sibling) -> warns, does NOT merge
    dup = client.post(
        "/api/v1/office/enquiries",
        json={
            "source": "whatsapp",
            "studentName": "Rohan Sharma",
            "age": 18,
            "phone": "9822011001",
            "preferredVehicleType": "scooter",
        },
        headers=STAFF,
    )
    assert dup.status_code == 201
    data = dup.json()
    assert data["duplicatePhoneWarning"] is True
    assert "L01" in data["matchingLearnerIds"]
    assert data["learnerId"] != "L01"

    # Request trial lesson for L03 (ENQ03) and convert to enrollment
    today = date.today()
    trial_resp = client.post(
        "/api/v1/office/enquiries/ENQ03/request-trial",
        json={
            "start": f"{today.isoformat()}T09:00:00+05:30",
            "end": f"{today.isoformat()}T09:45:00+05:30",
            "vehicleId": "V02",
            "instructorId": "I02",
            "notes": "Calm on clutch",
        },
        headers=STAFF,
    )
    assert trial_resp.status_code == 200
    assert trial_resp.json()["enquiry"]["stage"] == "trial_requested"
    assert trial_resp.json()["booking"]["kind"] == "trial"

    conv = client.post(
        "/api/v1/office/enquiries/ENQ03/convert",
        json={"courseCode": "CAR", "paymentPlan": "half_split", "createInvoice": True},
        headers=STAFF,
    )
    assert conv.status_code == 201
    assert conv.json()["learnerId"] == "L03"
    assert conv.json()["courseCode"] == "CAR"

    enq03 = client.get("/api/v1/office/enquiries/ENQ03", headers=STAFF).json()
    assert enq03["stage"] == "converted"
    assert len(enq03["events"]) >= 3


def test_refresher_requires_existing_licence_confirmation(client):
    bad = client.post(
        "/api/v1/office/enrollments",
        json={"learnerId": "L03", "courseCode": "REFRESH", "existingLicenceConfirmed": False},
        headers=STAFF,
    )
    assert bad.status_code == 422
    assert bad.json()["code"] == "EXISTING_LICENCE_REQUIRED"

    ok = client.post(
        "/api/v1/office/enrollments",
        json={"learnerId": "L03", "courseCode": "REFRESH", "existingLicenceConfirmed": True},
        headers=STAFF,
    )
    assert ok.status_code == 201


def test_parent_and_learner_access_isolation(client):
    # P01 linked to L01 only
    assert client.get("/api/v1/office/learners/L01", headers=PARENT_P01).status_code == 200
    assert client.get("/api/v1/office/learners/L02", headers=PARENT_P01).status_code == 403
    assert client.get("/api/v1/office/learners", headers=PARENT_P01).json()[0]["id"] == "L01"
    assert client.get("/api/v1/office/parent-links?parentUserId=P01", headers=PARENT_P01).status_code == 200

    # Unrelated learner cannot view another learner's docs or invoices
    assert client.get("/api/v1/office/learners/L01/documents", headers=LEARNER_L02).status_code == 403
    assert client.get("/api/v1/office/invoices/INV01", headers=LEARNER_L02).status_code == 403
    assert client.get("/api/v1/office/learners/L01", headers=LEARNER_L01).status_code == 200


def test_document_upload_verify_and_digital_signature(client):
    # Upload synthetic PNG for L03
    png_bytes = b"\x89PNG\r\n\x1a\nfake-synthetic-doc"
    up = client.post(
        "/api/v1/office/learners/L03/documents",
        data={"docType": "id_proof", "title": "Demo ID Card"},
        files={"file": ("demo_id.png", png_bytes, "image/png")},
        headers=STAFF,
    )
    assert up.status_code == 201
    doc_id = up.json()["id"]
    assert up.json()["status"] == "received"

    # Unrelated learner cannot fetch binary file
    assert client.get(f"/api/v1/office/documents/{doc_id}/file", headers=LEARNER_L01).status_code == 403
    assert client.get(f"/api/v1/office/documents/{doc_id}/file", headers=STAFF).status_code == 200

    # Verify doc
    ver = client.patch(f"/api/v1/office/documents/{doc_id}/verify", json={"status": "verified"}, headers=STAFF)
    assert ver.status_code == 200
    assert ver.json()["status"] == "verified"

    # Digital signature persists
    sig_data = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
    sig = client.post(
        "/api/v1/office/learners/L03/signature",
        json={"signatureDataUrl": sig_data, "signerName": "Arjun Mehta"},
        headers=STAFF,
    )
    assert sig.status_code == 201
    docs = client.get("/api/v1/office/learners/L03/documents", headers=STAFF).json()
    assert any(d["docType"] == "enrollment_signature" and d["signatureDataUrl"] == sig_data for d in docs)


def test_billing_partial_payment_idempotency_gst_and_guards(client):
    # Initial INV01: ₹10,500 total, ₹5,250 paid, ₹5,250 due
    bal = client.get("/api/v1/office/balance?enrollmentId=E01", headers=STAFF).json()
    assert bal["totalPaise"] == 1050000
    assert bal["paidPaise"] == 525000
    assert bal["duePaise"] == 525000

    # Negative payment rejected
    neg = client.post(
        "/api/v1/office/invoices/INV01/payments",
        json={"amountPaise": -5000, "method": "cash"},
        headers=STAFF,
    )
    assert neg.status_code == 422

    # Overpayment rejected
    over = client.post(
        "/api/v1/office/invoices/INV01/payments",
        json={"amountPaise": 600000, "method": "upi"},
        headers=STAFF,
    )
    assert over.status_code == 409

    # Double-charging licence assistance on CAR_PLUS rejected
    dup_lic = client.post(
        "/api/v1/office/invoices/INV01/items",
        json={"category": "licence_service", "description": "Licence help", "unitPricePaise": 150000},
        headers=STAFF,
    )
    assert dup_lic.status_code == 409
    assert dup_lic.json()["code"] == "DUPLICATE_LICENCE_ASSISTANCE"

    # Idempotent payment: sending same Idempotency-Key twice changes balance only once
    headers_idem = {**STAFF, "Idempotency-Key": "pay-e01-final-001"}
    p1 = client.post(
        "/api/v1/office/invoices/INV01/payments",
        json={"amountPaise": 525000, "method": "upi", "reference": "UPI/FINAL/01"},
        headers=headers_idem,
    )
    assert p1.status_code == 201
    p2 = client.post(
        "/api/v1/office/invoices/INV01/payments",
        json={"amountPaise": 525000, "method": "upi", "reference": "UPI/FINAL/01"},
        headers=headers_idem,
    )
    assert p2.status_code == 201
    assert p1.json()["id"] == p2.json()["id"]

    inv1 = client.get("/api/v1/office/invoices/INV01", headers=STAFF).json()
    assert inv1["paidPaise"] == 1050000
    assert inv1["duePaise"] == 0
    assert inv1["status"] == "paid"

    # GST Exclusive + separate Government pass-through fee calculation check
    gst_inv = client.post(
        "/api/v1/office/invoices",
        json={
            "learnerId": "L03",
            "gstRateBps": 1800,
            "gstInclusive": False,
            "items": [
                {"category": "course", "description": "Course Fee", "unitPricePaise": 100000},
                {"category": "govt_fee", "description": "RTO Fee", "unitPricePaise": 50000},
            ],
        },
        headers=STAFF,
    )
    assert gst_inv.status_code == 201
    g = gst_inv.json()
    assert g["subtotalPaise"] == 100000
    assert g["gstPaise"] == 18000  # 18% only on school charge, NOT govt fee
    assert g["govtFeePaise"] == 50000
    assert g["totalPaise"] == 168000


def test_charge_sync_is_idempotent(client):
    r1 = client.post("/api/v1/office/charges/sync", json={}, headers=STAFF)
    assert r1.status_code == 200
    assert r1.json()["importedCount"] == 2  # EX01 (₹450) + RF01 (₹700)

    r2 = client.post("/api/v1/office/charges/sync", json={}, headers=STAFF)
    assert r2.status_code == 200
    assert r2.json()["importedCount"] == 0
    assert r2.json()["skippedDuplicates"] == 2


def test_instructor_payroll_calculation_and_exclusions(client):
    resp = client.get("/api/v1/office/payroll?period=month", headers=STAFF)
    assert resp.status_code == 200
    data = resp.json()
    by_id = {i["instructorId"]: i for i in data["instructors"]}

    # I02 has 11 completed road lessons (45m) + 1 completed extra (45m) = 12 * 45 = 540 min = 9 hrs * ₹200 = ₹1,800
    # CXL01 (cancelled), B12 (booked), and RTO01 (non-teaching rto) MUST be excluded!
    i02 = by_id["I02"]
    assert i02["completedLessonCount"] == 12
    assert i02["excludedLessonCount"] == 3
    assert i02["totalActualMinutes"] == 540
    assert i02["earningsPaise"] == 180000

    # Verify single 45-min lesson at ₹200/hr == ₹150 (15000 paise)
    assert i02["lessons"][0]["earningsPaise"] == 15000


def test_owner_report_metrics_and_zero_denominator_handling(client):
    d = date.today()
    # Wide range containing seeded month fixtures (3/4 enquiries converted = 75%, 1/2 first attempts passed = 50%)
    resp = client.get(
        f"/api/v1/office/reports/owner?period=custom&from={(d - timedelta(days=20)).isoformat()}&to={d.isoformat()}",
        headers=STAFF,
    )
    assert resp.status_code == 200
    r = resp.json()
    assert r["totalEnquiries"] == 4
    assert r["convertedEnquiries"] == 3
    assert r["conversionRatePercent"] == 75.0
    assert r["firstAttemptTotal"] == 2
    assert r["firstAttemptPassed"] == 1
    assert r["firstAttemptPassRatePercent"] == 50.0
    assert r["govtFeePassThroughPaise"] == 50000
    assert r["fleetBreakdownCount"] == 3  # V03 (1) + V07 (2)
    assert r["totalBilledPaise"] == r["schoolIncomeBilledPaise"] + r["govtFeePassThroughPaise"]

    # Empty future date range -> zero denominators return null gracefully
    future = d + timedelta(days=90)
    empty = client.get(
        f"/api/v1/office/reports/owner?period=custom&from={future.isoformat()}&to={future.isoformat()}",
        headers=STAFF,
    )
    assert empty.status_code == 200
    er = empty.json()
    assert er["totalEnquiries"] == 0
    assert er["conversionRatePercent"] is None
    assert er["firstAttemptPassRatePercent"] is None


def test_follow_up_date_validation_ist_and_overdue_preservation(client):
    from datetime import datetime, timezone

    ist = timezone(timedelta(hours=5, minutes=30))
    today_ist = datetime.now(ist).date()
    yesterday_ist = today_ist - timedelta(days=1)
    tomorrow_ist = today_ist + timedelta(days=1)

    # Yesterday rejected on create
    bad = client.post(
        "/api/v1/office/enquiries",
        json={
            "source": "call",
            "studentName": "Past Date Lead",
            "phone": "9811122233",
            "preferredVehicleType": "car",
            "followUpDate": yesterday_ist.isoformat(),
        },
        headers=STAFF,
    )
    assert bad.status_code == 422
    assert bad.json()["code"] == "INVALID_FOLLOW_UP_DATE"

    # Today accepted
    ok_today = client.post(
        "/api/v1/office/enquiries",
        json={
            "source": "call",
            "studentName": "Today Lead",
            "phone": "9811122234",
            "preferredVehicleType": "car",
            "followUpDate": today_ist.isoformat(),
        },
        headers=STAFF,
    )
    assert ok_today.status_code == 201
    enq_id = ok_today.json()["id"]

    # Tomorrow accepted
    ok_tomorrow = client.post(
        "/api/v1/office/enquiries",
        json={
            "source": "whatsapp",
            "studentName": "Tomorrow Lead",
            "phone": "9811122235",
            "preferredVehicleType": "scooter",
            "followUpDate": tomorrow_ist.isoformat(),
        },
        headers=STAFF,
    )
    assert ok_tomorrow.status_code == 201

    # Changing follow-up date to a new past date rejected on PATCH
    bad_patch = client.patch(
        f"/api/v1/office/enquiries/{enq_id}",
        json={"followUpDate": yesterday_ist.isoformat()},
        headers=STAFF,
    )
    assert bad_patch.status_code == 422
    assert bad_patch.json()["code"] == "INVALID_FOLLOW_UP_DATE"


def test_duplicate_course_invoice_blocked_and_three_installments(client):
    # Duplicate base course invoice for existing enrollment E01 is blocked
    dup_inv = client.post(
        "/api/v1/office/invoices",
        json={
            "learnerId": "L01",
            "enrollmentId": "E01",
            "items": [
                {"category": "course", "description": "Duplicate Course Fee", "unitPricePaise": 1050000},
            ],
        },
        headers=STAFF,
    )
    assert dup_inv.status_code == 409
    assert dup_inv.json()["code"] == "DUPLICATE_COURSE_INVOICE"

    # Multi-installment flow: ₹10,500 = ₹5,250 + ₹3,000 + ₹2,250
    inv = client.post(
        "/api/v1/office/invoices",
        json={
            "learnerId": "L03",
            "gstRateBps": 0,
            "gstInclusive": False,
            "items": [
                {"category": "course", "description": "Installment Course", "unitPricePaise": 1050000},
            ],
        },
        headers=STAFF,
    )
    assert inv.status_code == 201
    inv_id = inv.json()["id"]
    assert inv.json()["status"] == "unpaid"

    for amount, expected_status, expected_due in [
        (525000, "partial", 525000),
        (300000, "partial", 225000),
        (225000, "paid", 0),
    ]:
        p = client.post(
            f"/api/v1/office/invoices/{inv_id}/payments",
            json={"amountPaise": amount, "method": "upi"},
            headers=STAFF,
        )
        assert p.status_code == 201
        cur = client.get(f"/api/v1/office/invoices/{inv_id}", headers=STAFF).json()
        assert cur["status"] == expected_status
        assert cur["duePaise"] == expected_due

    final_inv = client.get(f"/api/v1/office/invoices/{inv_id}", headers=STAFF).json()
    assert final_inv["totalPaise"] == 1050000
    assert final_inv["paidPaise"] == 1050000
    assert final_inv["duePaise"] == 0
    assert len(final_inv["payments"]) == 3

    # Additional payment on already-paid invoice rejected
    extra_pay = client.post(
        f"/api/v1/office/invoices/{inv_id}/payments",
        json={"amountPaise": 10000, "method": "cash"},
        headers=STAFF,
    )
    assert extra_pay.status_code == 409
    assert extra_pay.json()["code"] == "INVOICE_ALREADY_PAID"

    # Future payment date rejected
    from datetime import datetime, timezone

    ist = timezone(timedelta(hours=5, minutes=30))
    future_dt = (datetime.now(ist) + timedelta(days=2)).isoformat()
    inv2 = client.post(
        "/api/v1/office/invoices",
        json={
            "learnerId": "L03",
            "gstRateBps": 0,
            "items": [{"category": "extra_lesson", "description": "Extra", "unitPricePaise": 45000}],
        },
        headers=STAFF,
    ).json()
    future_pay = client.post(
        f"/api/v1/office/invoices/{inv2['id']}/payments",
        json={"amountPaise": 45000, "method": "upi", "receivedAt": future_dt},
        headers=STAFF,
    )
    assert future_pay.status_code == 422
    assert future_pay.json()["code"] == "INVALID_PAYMENT_DATE"


def test_payroll_summary_rate_history_payouts_idempotency_and_instructor_rbac(client):
    INSTRUCTOR_I02 = {"X-User-Id": "U_I02"}
    INSTRUCTOR_I03 = {"X-User-Id": "U_I03", "X-User-Role": "instructor", "X-Instructor-Id": "I03"}

    # 1. Initial payroll summary syncs real lessons (I02: 12 completed * 45m @ ₹200/hr = ₹1,800)
    s1 = client.get("/api/v1/office/payroll/summary?period=month", headers=STAFF)
    assert s1.status_code == 200
    by_id = {r["instructorId"]: r for r in s1.json()["instructors"]}
    assert "I02" in by_id
    i02 = by_id["I02"]
    assert i02["completedLessonCount"] == 12
    assert i02["totalActualMinutes"] == 540
    assert i02["allTimeEarningsPaise"] == 180000
    assert i02["pendingBalancePaise"] == 180000
    assert i02["lessons"][0]["earningsPaise"] == 15000  # 45 min @ ₹200/hr = ₹150

    # 2. Updating hourly rate to ₹300/hr does NOT alter finalized historical earnings
    rate_upd = client.put(
        "/api/v1/office/payroll/instructors/I02/rate",
        json={"newRatePaise": 30000, "notes": "Annual review"},
        headers=STAFF,
    )
    assert rate_upd.status_code == 200
    assert rate_upd.json()["oldRatePaise"] == 20000
    assert rate_upd.json()["newRatePaise"] == 30000

    # Instructor cannot edit their own rate (403)
    bad_rate = client.put(
        "/api/v1/office/payroll/instructors/I02/rate",
        json={"newRatePaise": 50000},
        headers=INSTRUCTOR_I02,
    )
    assert bad_rate.status_code == 403

    # Finalized earnings remain ₹1,800
    s2 = client.get("/api/v1/office/payroll/summary?period=month", headers=STAFF).json()
    i02_after_rate = {r["instructorId"]: r for r in s2["instructors"]}["I02"]
    assert i02_after_rate["allTimeEarningsPaise"] == 180000

    # 3. Partial payout with idempotency (double click returns same record!)
    idem_headers = {**STAFF, "Idempotency-Key": "payout-i02-part-001"}
    p1 = client.post(
        "/api/v1/office/payroll/instructors/I02/payout",
        json={"amountPaise": 100000, "method": "simulated_bank"},
        headers=idem_headers,
    )
    assert p1.status_code == 201
    p2 = client.post(
        "/api/v1/office/payroll/instructors/I02/payout",
        json={"amountPaise": 100000, "method": "simulated_bank"},
        headers=idem_headers,
    )
    assert p2.status_code == 201
    assert p1.json()["payment"]["id"] == p2.json()["payment"]["id"]
    assert p2.json()["duplicate"] is True

    # Over-payout rejected (only ₹800 pending)
    over = client.post(
        "/api/v1/office/payroll/instructors/I02/payout",
        json={"amountPaise": 90000, "method": "simulated_bank"},
        headers=STAFF,
    )
    assert over.status_code == 409
    assert over.json()["code"] == "PAYOUT_EXCEEDS_PENDING"

    # Negative/zero rejected
    neg = client.post(
        "/api/v1/office/payroll/instructors/I02/payout",
        json={"amountPaise": 0, "method": "simulated_bank"},
        headers=STAFF,
    )
    assert neg.status_code == 422

    # 4. Instructor can view own earnings, CANNOT view another instructor's earnings
    mine = client.get("/api/v1/office/payroll/my-earnings", headers=INSTRUCTOR_I02)
    assert mine.status_code == 200
    assert mine.json()["instructorId"] == "I02"
    assert mine.json()["totalPaidPaise"] == 100000
    assert mine.json()["pendingPaise"] == 80000

    forbidden = client.get("/api/v1/office/payroll/my-earnings?instructorId=I02", headers=INSTRUCTOR_I03)
    assert forbidden.status_code == 403

    # 5. Reversing a payout restores pending balance accurately
    pay_id = p1.json()["payment"]["id"]
    rev = client.patch(
        f"/api/v1/office/payroll/payments/{pay_id}/status",
        json={"status": "reversed", "failureReason": "Bank bounced"},
        headers=STAFF,
    )
    assert rev.status_code == 200
    assert rev.json()["payment"]["status"] == "reversed"

    mine_after_rev = client.get("/api/v1/office/payroll/my-earnings", headers=INSTRUCTOR_I02).json()
    assert mine_after_rev["totalPaidPaise"] == 0
    assert mine_after_rev["pendingPaise"] == 180000

    # 6. Full payout sets pending balance to 0
    full_pay = client.post(
        "/api/v1/office/payroll/instructors/I02/payout",
        json={"amountPaise": 180000, "method": "simulated_upi"},
        headers=STAFF,
    )
    assert full_pay.status_code == 201
    final_mine = client.get("/api/v1/office/payroll/my-earnings", headers=INSTRUCTOR_I02).json()
    assert final_mine["totalPaidPaise"] == 180000
    assert final_mine["pendingPaise"] == 0
