import json
from datetime import date, timedelta
from sqlalchemy.orm import Session

from app.features.support.models import LicenceCase, MockQuestion, SupportSetting, Vehicle, VehicleDocument


def seed_vehicles(db: Session) -> None:
    today = date.today()
    cars = [
        ("V01", "MH-12-FG-1001", "Maruti Suzuki", "Swift", "excellent", "available", 24100, 45, 30),
        ("V02", "MH-12-FG-1002", "Hyundai", "Grand i10 Nios", "excellent", "available", 18300, 90, 55),
        ("V03", "MH-12-FG-1003", "Maruti Suzuki", "Baleno", "fair", "under_maintenance", 41200, 120, -2),
        ("V04", "MH-12-FG-1004", "Tata", "Altroz", "good", "available", 29500, 60, 22),
        ("V05", "MH-12-FG-1005", "Hyundai", "i20", "good", "available", 31800, 15, 40),
        ("V06", "MH-12-FG-1006", "Maruti Suzuki", "Wagon R", "good", "available", 35600, 75, 18),
        ("V07", "MH-12-FG-1007", "Maruti Suzuki", "Swift", "fair", "available", 47900, 50, 10),
        ("V08", "MH-12-FG-1008", "Tata", "Tiago", "good", "available", 22100, 110, 60),
        ("V09", "MH-12-FG-1009", "Honda", "Amaze", "excellent", "available", 14500, 150, 70),
        ("V10", "MH-12-FG-1010", "Maruti Suzuki", "Dzire", "good", "available", 38400, 20, 14),
        ("V11", "MH-12-FG-1011", "Hyundai", "Aura", "good", "in_use", 27300, 80, 45),
        ("V12", "MH-12-FG-1012", "Tata", "Punch", "excellent", "available", 11200, 180, 90),
    ]
    scooters = [
        ("S01", "MH-12-FG-2001", "Honda", "Activa 6G", "good", "available", 16200, 7, 25),
        ("S02", "MH-12-FG-2002", "TVS", "Jupiter", "excellent", "available", 9400, 100, 50),
        ("S03", "MH-12-FG-2003", "Suzuki", "Access 125", "good", "available", 13700, 40, 32),
        ("S04", "MH-12-FG-2004", "Honda", "Dio", "fair", "available", 21400, -3, 12),
        ("S05", "MH-12-FG-2005", "TVS", "Ntorq 125", "good", "available", 11800, 65, 28),
        ("S06", "MH-12-FG-2006", "Hero", "Pleasure Plus", "good", "available", 15900, 95, 38),
    ]

    for vid, reg, make, model, cond, status, odo, ins_days, svc_days in cars:
        if not db.query(Vehicle).filter(Vehicle.id == vid).first():
            db.add(
                Vehicle(
                    id=vid,
                    registration_number=reg,
                    vehicle_type="car",
                    manufacturer=make,
                    model=model,
                    dual_control=True,
                    condition=cond,
                    status=status,
                    insurance_provider="New India Assurance",
                    insurance_policy_no=f"NIA-FG-{vid}-2026",
                    insurance_expiry=today + timedelta(days=ins_days),
                    next_service_date=today + timedelta(days=svc_days),
                    odometer_km=odo,
                    notes="Dual-control training car with instructor brake.",
                )
            )

    for vid, reg, make, model, cond, status, odo, ins_days, svc_days in scooters:
        if not db.query(Vehicle).filter(Vehicle.id == vid).first():
            db.add(
                Vehicle(
                    id=vid,
                    registration_number=reg,
                    vehicle_type="scooter",
                    manufacturer=make,
                    model=model,
                    dual_control=False,
                    condition=cond,
                    status=status,
                    insurance_provider="ICICI Lombard",
                    insurance_policy_no=f"ICL-FG-{vid}-2026",
                    insurance_expiry=today + timedelta(days=ins_days),
                    next_service_date=today + timedelta(days=svc_days),
                    odometer_km=odo,
                    notes="Two-wheeler gearless training scooter.",
                )
            )
    db.commit()


def seed_vehicle_documents(db: Session) -> None:
    today = date.today()
    docs = [
        ("DOC-V01-RC", "V01", "rc", "RC Book - V01 Swift", "MH12-RC-1001", today - timedelta(days=400), today + timedelta(days=1400), "verified"),
        ("DOC-V01-INS", "V01", "insurance", "Comprehensive Insurance - V01", "NIA-FG-V01-2026", today - timedelta(days=320), today + timedelta(days=45), "verified"),
        ("DOC-V07-RC", "V07", "rc", "RC Book - V07 Swift", "MH12-RC-1007", today - timedelta(days=600), today + timedelta(days=1200), "verified"),
        ("DOC-V07-PUC", "V07", "puc", "PUC Certificate - V07", "PUC-V07-2026", today - timedelta(days=160), today + timedelta(days=20), "verified"),
        ("DOC-S01-INS", "S01", "insurance", "Two-Wheeler Insurance - S01 Activa", "ICL-FG-S01-2026", today - timedelta(days=358), today + timedelta(days=7), "verified"),
        ("DOC-S04-INS", "S04", "insurance", "Two-Wheeler Insurance - S04 Dio", "ICL-FG-S04-2026", today - timedelta(days=368), today - timedelta(days=3), "pending"),
        ("DOC-V03-FIT", "V03", "fitness", "Fitness Certificate - V03 Baleno", "FIT-V03-2026", today - timedelta(days=350), today + timedelta(days=15), "pending"),
    ]
    for did, vid, dtype, title, dnum, idate, edate, ver in docs:
        if not db.query(VehicleDocument).filter(VehicleDocument.id == did).first():
            db.add(
                VehicleDocument(
                    id=did,
                    vehicle_id=vid,
                    doc_type=dtype,
                    title=title,
                    document_number=dnum,
                    issue_date=idate,
                    expiry_date=edate,
                    verification_status=ver,
                    is_synthetic=True,
                    notes="Synthetic demonstration document.",
                )
            )
    db.commit()


def seed_licence_cases(db: Session) -> None:
    d = date.today() + timedelta(days=1)
    cases = [
        ("LIC-L01", "L01", "eligible_for_test", True, "MH12-LL-2026-00101", d - timedelta(days=35), None, "V07", "RTO-PN-8841"),
        ("LIC-L02", "L02", "documents_pending", False, None, None, None, "S01", None),
        ("LIC-L04", "L04", "eligible_for_test", True, "MH12-LL-2026-00104", d - timedelta(days=50), None, "V04", "RTO-PN-8844"),
    ]
    for cid, lid, stage, is_ll, ll_no, ll_issue, ll_exp, veh, rto_ref in cases:
        if not db.query(LicenceCase).filter(LicenceCase.learner_id == lid).first():
            db.add(
                LicenceCase(
                    id=cid,
                    learner_id=lid,
                    stage=stage,
                    is_existing_ll_holder=is_ll,
                    ll_number=ll_no,
                    ll_issue_date=ll_issue,
                    ll_recorded_expiry_date=ll_exp,
                    practised_vehicle_id=veh,
                    rto_reference=rto_ref,
                    notes="Seeded synthetic licence case.",
                )
            )
    db.commit()


def seed_mock_questions(db: Session) -> None:
    if not db.query(SupportSetting).filter(SupportSetting.key == "theory_readiness_threshold").first():
        db.add(
            SupportSetting(
                key="theory_readiness_threshold",
                value="80",
                description="Configurable school rule: minimum mock test score (%) to mark learner ready for theory test.",
            )
        )

    questions = [
        ("Q01", "road_signs", "What does this octagonal red sign mean?", "STOP", ["Give way", "Stop completely before the stop line", "No parking", "One way"], 1, "An octagonal red STOP sign mandates a complete stop before entering the intersection."),
        ("Q02", "road_signs", "What does this inverted red-bordered triangle indicate?", "GIVE_WAY", ["Stop permanently", "Give way to traffic on the main road", "Hospital ahead", "Speed limit 30"], 1, "Yield/Give Way requires slowing down and giving priority to cross traffic."),
        ("Q03", "road_signs", "What does a circular sign with a red slash over 'P' indicate?", "NO_PARKING", ["Parking permitted", "No parking", "One way only", "Pedestrian crossing"], 1, "A circle with a diagonal slash over P prohibits parking in that zone."),
        ("Q04", "road_signs", "What does this blue circular sign with an arrow pointing straight ahead mean?", "STRAIGHT_ONLY", ["Compulsory ahead only", "No entry", "U-turn allowed", "Slippery road"], 0, "Blue circular signs are mandatory signs instructing drivers to go straight ahead only."),
        ("Q05", "traffic_rules", "Near a pedestrian crossing with pedestrians waiting to cross, you should:", "ZEBRA", ["Honk continuously and speed up", "Stop and let pedestrians cross safely", "Flash headlights and pass", "Overtake from the left"], 1, "Pedestrians always have right of way at zebra crossings."),
        ("Q06", "traffic_rules", "While driving on a two-lane road in India, which side should you normally overtake from?", None, ["Left side", "Right side", "Either side freely", "Road shoulder"], 1, "Overtake from the right side except when the vehicle ahead is turning right and signals."),
        ("Q07", "right_of_way", "When an ambulance with flashing siren approaches from behind, you must:", None, ["Race ahead of it", "Move safely to the side and allow free passage", "Stop abruptly in the middle lane", "Ignore it if you have a green light"], 1, "Emergency vehicles always have top priority."),
        ("Q08", "safety", "Using a handheld mobile phone while driving is:", None, ["Allowed below 30 km/h", "Allowed in traffic jams", "Prohibited by law as it distracts the driver", "Allowed only on highways"], 2, "Mobile phone usage while driving is illegal and severely increases crash risk."),
        ("Q09", "traffic_rules", "What is the validity period of a Learner's Licence (LL) under the rules in this brief?", None, ["3 months", "6 calendar months", "1 year", "5 years"], 1, "A Learner's Licence is valid for 6 calendar months from the issue date."),
        ("Q10", "safety", "Before moving off uphill on a slope (hill start), you should:", None, ["Release handbrake first without gas", "Use handbrake + clutch biting point smoothly", "Keep car in neutral", "Press both brakes together and accelerate"], 1, "Holding with the handbrake and finding the biting point prevents rolling backward."),
    ]
    for qid, cat, text, sign, opts, corr, expl in questions:
        if not db.query(MockQuestion).filter(MockQuestion.id == qid).first():
            db.add(
                MockQuestion(
                    id=qid,
                    category=cat,
                    question_text=text,
                    sign_code=sign,
                    options_json=json.dumps(opts),
                    correct_index=corr,
                    explanation=expl,
                    is_active=True,
                )
            )
    db.commit()


def seed_support_data(db: Session) -> None:
    seed_vehicles(db)
    seed_vehicle_documents(db)
    seed_licence_cases(db)
    seed_mock_questions(db)
