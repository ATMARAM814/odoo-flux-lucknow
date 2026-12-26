"""Idempotent seed script for FirstGear Operations (Rutraj's module).

Seeds:
- 10 synthetic instructors I01..I10 matching PDF & Team_Integration.md
- Morning (06:00-13:00) and evening (13:00-20:00) weekly shifts
- I01 on sick leave on demo morning D
- L01 Rahul: 11 completed road lessons, 2 simulator sessions, B12 booked at D 07:00-07:45 (I02, V07)
- L01 practical feedback history with weak reverse parking & hill start
- L02 Priya: 3 completed scooter lessons with female instructor I03 on S01
"""
from __future__ import annotations

from datetime import datetime, timedelta
from sqlalchemy.orm import Session

from app.core.time_utils import IST, demo_day_date_str, parse_hhmm, to_utc_naive
from app.features.operations.models import (
    Instructor,
    InstructorLeave,
    InstructorShift,
    Lesson,
    LessonAssignmentHistory,
    LessonFeedback,
    SkillRating,
)

SEED_INSTRUCTORS = [
    ("I01", "Arjun Verma", "9810000101", "i01@firstgear.in", "male", "LMV-TR, Defensive Driving", 7, ["car"], 22000, "active", "Senior dual-control car specialist."),
    ("I02", "Rajesh Pawar", "9810000102", "i02@firstgear.in", "male", "LMV-TR, RTO Test Prep", 6, ["car"], 20000, "active", "Patient instructor focused on clutch control and hill starts."),
    ("I03", "Meera Deshmukh", "9810000103", "i03@firstgear.in", "female", "LMV-TR, MCWOG", 5, ["car", "scooter"], 21000, "active", "Top-rated woman instructor for both cars and scooters."),
    ("I04", "Suresh Patil", "9810000104", "i04@firstgear.in", "male", "LMV-TR", 8, ["car"], 22000, "active", "Highway confidence and refresher session specialist."),
    ("I05", "Anita Kulkarni", "9810000105", "i05@firstgear.in", "female", "MCWOG, Road Safety", 4, ["scooter"], 18000, "active", "Scooter balance and urban traffic specialist."),
    ("I06", "Nikhil Joshi", "9810000106", "i06@firstgear.in", "male", "LMV-TR, Simulator Coach", 5, ["car"], 20000, "active", "Leads simulator and evening car batches."),
    ("I07", "Kavita Rao", "9810000107", "i07@firstgear.in", "female", "LMV-TR, MCWOG", 6, ["car", "scooter"], 21000, "active", "Preferred instructor for nervous beginners."),
    ("I08", "Prakash More", "9810000108", "i08@firstgear.in", "male", "MCWOG", 3, ["scooter"], 17000, "active", "Morning scooter batch instructor."),
    ("I09", "Deepak Sawant", "9810000109", "i09@firstgear.in", "male", "LMV-TR, Defensive Driving", 9, ["car"], 24000, "active", "Senior examiner prep instructor."),
    ("I10", "Pooja Bhosale", "9810000110", "i10@firstgear.in", "female", "LMV-TR, MCWOG", 4, ["car", "scooter"], 19500, "active", "Evening shift car and two-wheeler trainer."),
]


def seed_operations(db: Session) -> dict[str, int]:
    counts = {"instructors": 0, "shifts": 0, "leaves": 0, "lessons": 0, "feedback": 0}

    # 1. Seed 10 instructors
    for iid, name, phone, email, gender, qual, exp, vtypes, rate, status, bio in SEED_INSTRUCTORS:
        if not db.get(Instructor, iid):
            db.add(
                Instructor(
                    id=iid,
                    name=name,
                    phone=phone,
                    email=email,
                    gender=gender,
                    qualifications=qual,
                    experience_years=exp,
                    vehicle_types=vtypes,
                    hourly_rate_paise=rate,
                    status=status,
                    bio=bio,
                )
            )
            counts["instructors"] += 1
    db.flush()

    # 2. Seed weekly morning & evening shifts (Mon-Sun)
    for idx, (iid, *_rest) in enumerate(SEED_INSTRUCTORS):
        existing_shifts = db.query(InstructorShift).filter(InstructorShift.instructor_id == iid).count()
        if existing_shifts > 0:
            continue
        for dow in range(7):
            # Morning shift instructors get morning every day; several also work evening
            if idx % 2 == 0 or iid in {"I01", "I02", "I03", "I05", "I07"}:
                db.add(
                    InstructorShift(
                        id=f"SH-{iid}-{dow}-M",
                        instructor_id=iid,
                        day_of_week=dow,
                        shift_type="morning",
                        start_time="06:00",
                        end_time="13:00",
                        is_active=True,
                    )
                )
                counts["shifts"] += 1
            if idx % 2 == 1 or iid in {"I02", "I03", "I04", "I06", "I07", "I09", "I10"}:
                db.add(
                    InstructorShift(
                        id=f"SH-{iid}-{dow}-E",
                        instructor_id=iid,
                        day_of_week=dow,
                        shift_type="evening",
                        start_time="13:00",
                        end_time="20:00",
                        is_active=True,
                    )
                )
                counts["shifts"] += 1
    db.flush()

    # 3. Demo day D sick leave for I01 (matching Team_Integration.md)
    day_d = demo_day_date_str(0)
    sick_id = "LV-I01-D"
    if not db.get(InstructorLeave, sick_id):
        db.add(
            InstructorLeave(
                id=sick_id,
                instructor_id="I01",
                leave_type="sick",
                start_dt=to_utc_naive(parse_hhmm(day_d, "06:00")),
                end_dt=to_utc_naive(parse_hhmm(day_d, "20:00")),
                reason="Fever — called in sick before morning shift",
                status="approved",
            )
        )
        counts["leaves"] += 1

    # 4. Seed L01 Rahul's 11 completed road lessons (B01..B11), 2 simulator sessions, and booked B12
    for i in range(1, 12):
        lid = f"B{i:02d}"
        if db.get(Lesson, lid):
            continue
        lesson_date = demo_day_date_str(-(13 - i))
        start_ist = parse_hhmm(lesson_date, "07:00")
        end_ist = start_ist + timedelta(minutes=45)
        lesson = Lesson(
            id=lid,
            learner_id="L01",
            enrollment_id="E01",
            instructor_id="I02",
            vehicle_id="V07",
            vehicle_type="car",
            kind="road",
            status="completed",
            scheduled_start=to_utc_naive(start_ist),
            scheduled_end=to_utc_naive(end_ist),
            actual_start=to_utc_naive(start_ist),
            actual_end=to_utc_naive(end_ist),
            actual_minutes=45,
            attendance="present",
            driver_id="L01",
            pickup_required=True,
            pickup_address="Flat 402, Shivajinagar, Pune",
            charge_paise=0,
            credit_consumed=True,
            completed_by="U-I02",
            completed_at=to_utc_naive(end_ist),
            notes=f"Completed road lesson {i} of 20.",
        )
        db.add(lesson)
        db.add(
            LessonAssignmentHistory(
                id=f"HIST-{lid}-CREATE",
                lesson_id=lid,
                event_type="created",
                new_instructor_id="I02",
                new_vehicle_id="V07",
                new_start=to_utc_naive(start_ist),
                new_end=to_utc_naive(end_ist),
                reason="Initial course booking",
                actor_user_id="U-STAFF",
            )
        )
        counts["lessons"] += 1

    # Two simulator sessions (must NOT consume road credits)
    for idx in (1, 2):
        sim_id = f"SIM-L01-{idx}"
        if db.get(Lesson, sim_id):
            continue
        sim_date = demo_day_date_str(-(8 - idx * 2))
        s_ist = parse_hhmm(sim_date, "11:00")
        e_ist = s_ist + timedelta(minutes=45)
        db.add(
            Lesson(
                id=sim_id,
                learner_id="L01",
                enrollment_id="E01",
                instructor_id="I06",
                vehicle_id=None,
                vehicle_type="car",
                kind="simulator",
                status="completed",
                scheduled_start=to_utc_naive(s_ist),
                scheduled_end=to_utc_naive(e_ist),
                actual_start=to_utc_naive(s_ist),
                actual_end=to_utc_naive(e_ist),
                actual_minutes=45,
                attendance="present",
                driver_id="L01",
                credit_consumed=False,
                completed_by="U-STAFF",
                completed_at=to_utc_naive(e_ist),
                notes=f"Simulator session {idx} completed.",
            )
        )
        counts["lessons"] += 1

    # B12 booked for D 07:00-07:45 with I02 and V07
    if not db.get(Lesson, "B12"):
        b12_start = parse_hhmm(day_d, "07:00")
        b12_end = parse_hhmm(day_d, "07:45")
        db.add(
            Lesson(
                id="B12",
                learner_id="L01",
                enrollment_id="E01",
                instructor_id="I02",
                vehicle_id="V07",
                vehicle_type="car",
                kind="road",
                status="booked",
                scheduled_start=to_utc_naive(b12_start),
                scheduled_end=to_utc_naive(b12_end),
                attendance="pending",
                pickup_required=True,
                pickup_address="Flat 402, Shivajinagar, Pune",
                charge_paise=0,
                credit_consumed=False,
                reminder_dedupe_key="reminder:B12",
                notes="Lesson 12: practise reverse parking and hill start.",
            )
        )
        db.add(
            LessonAssignmentHistory(
                id="HIST-B12-CREATE",
                lesson_id="B12",
                event_type="created",
                new_instructor_id="I02",
                new_vehicle_id="V07",
                new_start=to_utc_naive(b12_start),
                new_end=to_utc_naive(b12_end),
                reason="Scheduled demo morning lesson B12",
                actor_user_id="U-STAFF",
            )
        )
        counts["lessons"] += 1

    # 5. Seed L02 Priya's 3 scooter lessons + upcoming booking on S01 with woman instructor I03
    for i in range(1, 4):
        sid = f"SC-L02-{i:02d}"
        if db.get(Lesson, sid):
            continue
        sdate = demo_day_date_str(-(5 - i))
        s_ist = parse_hhmm(sdate, "08:00")
        e_ist = s_ist + timedelta(minutes=30)
        db.add(
            Lesson(
                id=sid,
                learner_id="L02",
                enrollment_id="E02",
                instructor_id="I03",
                vehicle_id="S01",
                vehicle_type="scooter",
                kind="road",
                status="completed",
                scheduled_start=to_utc_naive(s_ist),
                scheduled_end=to_utc_naive(e_ist),
                actual_start=to_utc_naive(s_ist),
                actual_end=to_utc_naive(e_ist),
                actual_minutes=30,
                attendance="present",
                driver_id="L02",
                credit_consumed=True,
                completed_by="U-I03",
                completed_at=to_utc_naive(e_ist),
                notes=f"Scooter lesson {i} completed.",
            )
        )
        counts["lessons"] += 1

    if not db.get(Lesson, "SC-L02-04"):
        s_ist = parse_hhmm(day_d, "08:00")
        e_ist = parse_hhmm(day_d, "08:30")
        db.add(
            Lesson(
                id="SC-L02-04",
                learner_id="L02",
                enrollment_id="E02",
                instructor_id="I03",
                vehicle_id="S01",
                vehicle_type="scooter",
                kind="road",
                status="booked",
                scheduled_start=to_utc_naive(s_ist),
                scheduled_end=to_utc_naive(e_ist),
                attendance="pending",
                credit_consumed=False,
                reminder_dedupe_key="reminder:SC-L02-04",
                notes="Practise figure-8 turns and mirror checks.",
            )
        )
        counts["lessons"] += 1

    db.flush()

    # 6. Seed L01 feedback on B09, B10, B11 so progress charts & handover view are rich immediately
    fb_samples = [
        (
            "B09",
            ["Steering Control", "Gear Shifting", "Clutch Control"],
            "Good lane discipline and smooth steering.",
            "Clutch release too quick on incline; reverse parking off-line.",
            "Stalled once on slight slope.",
            "Improving steadily on straight roads. Focus next on clutch bite point.",
            "Half-clutch hold drills and reverse bay alignment.",
            [("steering", "Steering Control", 3), ("clutch", "Clutch Control", 2), ("braking", "Braking", 3), ("gear_shift", "Gear Shifting", 3), ("reverse_parking", "Reverse Parking", 2), ("hill_start", "Hill Start", 2), ("observation", "Observation", 3), ("road_awareness", "Road Awareness", 3), ("traffic_rules", "Traffic Rule Compliance", 4)],
        ),
        (
            "B10",
            ["Reverse Parking", "Hill Start", "Braking"],
            "Calm braking response and consistent mirror checks.",
            "Reverse parking steering correction timing is late.",
            "Rolled back ~0.5m during hill start.",
            "Steering feels natural now; hill start and reverse parking need repetition.",
            "Parallel & reverse parking markers + handbrake hill start.",
            [("steering", "Steering Control", 4), ("clutch", "Clutch Control", 3), ("braking", "Braking", 4), ("gear_shift", "Gear Shifting", 3), ("reverse_parking", "Reverse Parking", 2), ("hill_start", "Hill Start", 2), ("observation", "Observation", 4), ("road_awareness", "Road Awareness", 3), ("traffic_rules", "Traffic Rule Compliance", 4)],
        ),
        (
            "B11",
            ["Hill Start", "Reverse Parking", "Traffic Rule Compliance"],
            "Steering, braking, and traffic rule compliance are test-ready.",
            "Still hesitates on reverse parking and steep hill starts.",
            "Crossed cone marker once in reverse bay.",
            "Strong overall progress after 11 lessons. Ready to drill weak spots in B12.",
            "Reverse parking between cones & hill start without rollback.",
            [("steering", "Steering Control", 4), ("clutch", "Clutch Control", 3), ("braking", "Braking", 4), ("gear_shift", "Gear Shifting", 4), ("reverse_parking", "Reverse Parking", 2), ("hill_start", "Hill Start", 2), ("observation", "Observation", 4), ("road_awareness", "Road Awareness", 4), ("traffic_rules", "Traffic Rule Compliance", 5)],
        ),
    ]
    for lid, topics, strengths, weaknesses, mistakes, text, next_prac, ratings in fb_samples:
        fb_id = f"FB-{lid}"
        if db.get(LessonFeedback, fb_id):
            continue
        fb = LessonFeedback(
            id=fb_id,
            lesson_id=lid,
            learner_id="L01",
            instructor_id="I02",
            topics_covered=topics,
            strengths=strengths,
            weaknesses=weaknesses,
            mistakes=mistakes,
            feedback_text=text,
            recommended_next_practice=next_prac,
        )
        db.add(fb)
        db.flush()
        for code, label, rating in ratings:
            db.add(
                SkillRating(
                    id=f"SR-{lid}-{code}",
                    feedback_id=fb_id,
                    lesson_id=lid,
                    learner_id="L01",
                    skill_code=code,
                    skill_label=label,
                    vehicle_type="car",
                    rating=rating,
                    practised=True,
                )
            )
        counts["feedback"] += 1

    db.commit()
    return counts
