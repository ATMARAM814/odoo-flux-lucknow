from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def _demo_date() -> date:
    # Next demo morning D
    return date.today() + timedelta(days=1)


class MockOfficeAdapter:
    """Deterministic fixtures for Atharv's Office module."""

    def __init__(self):
        d = _demo_date()
        self.learners = {
            "L01": {
                "id": "L01",
                "name": "Rahul Sharma",
                "phone": "+91-9822000011",
                "email": "rahul@firstgear.in",
                "pickup": "Flat 302, Baner Road, Pune",
                "preference": "any",
                "documentStatus": "verified",
                "documents": [
                    {"type": "id_proof", "label": "Aadhaar Card (Synthetic)", "status": "verified"},
                    {"type": "address_proof", "label": "Light Bill (Synthetic)", "status": "verified"},
                    {"type": "photo", "label": "Passport Photo", "status": "verified"},
                    {"type": "signature", "label": "Enrollment Signature", "status": "verified"},
                ],
                "hasLL": True,
                "linkedParentUserIds": ["U-P01"],
                "pendingBalancePaise": 525000,  # ₹5,250 pending out of ₹10,500
                "totalBilledPaise": 1050000,
                "totalPaidPaise": 525000,
                "enrollmentDate": (d - timedelta(days=40)).isoformat(),
            },
            "L02": {
                "id": "L02",
                "name": "Priya Nair",
                "phone": "+91-9822000012",
                "email": "priya@firstgear.in",
                "pickup": "Kothrud Depot, Pune",
                "preference": "woman_instructor",
                "documentStatus": "pending",
                "documents": [
                    {"type": "id_proof", "label": "Aadhaar Card (Synthetic)", "status": "received"},
                    {"type": "address_proof", "label": "Address Proof", "status": "missing"},
                    {"type": "photo", "label": "Passport Photo", "status": "received"},
                    {"type": "signature", "label": "Enrollment Signature", "status": "missing"},
                ],
                "hasLL": False,
                "linkedParentUserIds": [],
                "pendingBalancePaise": 175000,  # ₹1,750 pending out of ₹3,500
                "totalBilledPaise": 350000,
                "totalPaidPaise": 175000,
                "enrollmentDate": (d - timedelta(days=10)).isoformat(),
            },
            "L03": {
                "id": "L03",
                "name": "Aarav Mehta",
                "phone": "+91-9822000013",
                "email": "aarav@firstgear.in",
                "pickup": "Viman Nagar, Pune",
                "preference": "any",
                "documentStatus": "pending",
                "documents": [
                    {"type": "id_proof", "label": "ID Proof", "status": "missing"},
                    {"type": "address_proof", "label": "Address Proof", "status": "missing"},
                ],
                "hasLL": False,
                "linkedParentUserIds": [],
                "pendingBalancePaise": 0,
                "totalBilledPaise": 0,
                "totalPaidPaise": 0,
                "enrollmentDate": None,
            },
            "L04": {
                "id": "L04",
                "name": "Ananya Verma",
                "phone": "+91-9822000014",
                "email": "ananya@firstgear.in",
                "pickup": "Aundh, Pune",
                "preference": "woman_instructor",
                "documentStatus": "verified",
                "documents": [
                    {"type": "id_proof", "label": "PAN Card (Synthetic)", "status": "verified"},
                    {"type": "address_proof", "label": "Rent Agreement (Synthetic)", "status": "verified"},
                    {"type": "photo", "label": "Passport Photo", "status": "verified"},
                ],
                "hasLL": True,
                "linkedParentUserIds": [],
                "pendingBalancePaise": 0,
                "totalBilledPaise": 1050000,
                "totalPaidPaise": 1050000,
                "enrollmentDate": (d - timedelta(days=55)).isoformat(),
            },
        }
        self.enrollments = {
            "E01": {
                "id": "E01",
                "learnerId": "L01",
                "courseCode": "CAR_PLUS",
                "vehicleType": "car",
                "includedLessons": 20,
                "durationMin": 45,
                "simulatorCount": 4,
                "extraPricePaise": 45000,
                "status": "active",
            },
            "E02": {
                "id": "E02",
                "learnerId": "L02",
                "courseCode": "TWO",
                "vehicleType": "scooter",
                "includedLessons": 10,
                "durationMin": 30,
                "simulatorCount": 0,
                "extraPricePaise": 30000,
                "status": "active",
            },
            "E04": {
                "id": "E04",
                "learnerId": "L04",
                "courseCode": "CAR_PLUS",
                "vehicleType": "car",
                "includedLessons": 20,
                "durationMin": 45,
                "simulatorCount": 4,
                "extraPricePaise": 45000,
                "status": "active",
            },
        }

    def _db_learner(self, learner_id: str) -> dict | None:
        try:
            from sqlalchemy import select
            from features.office.db import get_session_factory
            from features.office.models import Learner as OfficeLearner, ParentLink
            odb = get_session_factory()()
            try:
                l = odb.get(OfficeLearner, learner_id)
                if not l:
                    return None
                parent_ids = list(odb.execute(
                    select(ParentLink.parent_user_id).where(
                        ParentLink.learner_id == l.id,
                        ParentLink.verified.is_(True),
                    )
                ).scalars().all())
                return {
                    "id": l.id,
                    "name": l.name,
                    "phone": l.phone,
                    "email": l.email,
                    "pickup": l.pickup_location or "",
                    "preference": l.instructor_preference or "any",
                    "documentStatus": l.document_status,
                    "documents": [],
                    "hasLL": bool(l.has_ll),
                    "linkedParentUserIds": parent_ids,
                }
            finally:
                odb.close()
        except Exception:
            return None

    def get_learner(self, learner_id: str) -> dict | None:
        base = self.learners.get(learner_id)
        db_l = self._db_learner(learner_id)
        if base and db_l:
            merged = dict(base)
            merged["linkedParentUserIds"] = db_l["linkedParentUserIds"]
            return merged
        return dict(base) if base else db_l

    def list_learners(self) -> list[dict]:
        by_id = {k: dict(v) for k, v in self.learners.items()}
        try:
            from features.office.db import get_session_factory
            from features.office.models import Learner as OfficeLearner
            odb = get_session_factory()()
            try:
                for l in odb.query(OfficeLearner).all():
                    db_l = self._db_learner(l.id)
                    if not db_l:
                        continue
                    if l.id in by_id:
                        by_id[l.id]["linkedParentUserIds"] = db_l["linkedParentUserIds"]
                    else:
                        by_id[l.id] = db_l
            finally:
                odb.close()
        except Exception:
            pass
        return list(by_id.values())

    def get_enrollments(self, learner_id: str) -> list[dict]:
        return [e for e in self.enrollments.values() if e["learnerId"] == learner_id]

    def get_outstanding_balance(self, learner_id: str) -> dict:
        learner = self.learners.get(learner_id)
        if not learner:
            return {"learnerId": learner_id, "totalBilledPaise": 0, "totalPaidPaise": 0, "pendingBalancePaise": 0}
        return {
            "learnerId": learner_id,
            "totalBilledPaise": learner["totalBilledPaise"],
            "totalPaidPaise": learner["totalPaidPaise"],
            "pendingBalancePaise": learner["pendingBalancePaise"],
        }


class MockOperationsAdapter:
    """Deterministic fixtures for Rutraj's Operations module."""

    def __init__(self):
        self.reset()

    def reset(self):
        d = _demo_date()
        self._disruptions: dict[str, dict] = {}
        self._rto_bookings: dict[str, dict] = {}
        self.instructors = {
            "I01": {"id": "I01", "name": "Sandeep More", "hourlyRatePaise": 20000, "status": "sick"},
            "I02": {"id": "I02", "name": "Ramesh Joshi", "hourlyRatePaise": 20000, "status": "available"},
            "I03": {"id": "I03", "name": "Kavita Deshpande", "hourlyRatePaise": 22000, "status": "available"},
            "I04": {"id": "I04", "name": "Prakash Sawant", "hourlyRatePaise": 20000, "status": "available"},
            "I05": {"id": "I05", "name": "Neha Gokhale", "hourlyRatePaise": 22000, "status": "available"},
        }
        self.lessons = [
            {
                "id": "B01",
                "learnerId": "L01",
                "enrollmentId": "E01",
                "kind": "road",
                "start": datetime(d.year, d.month, d.day, 7, 0, tzinfo=IST).replace(day=max(1, d.day - 1)).isoformat(),
                "end": datetime(d.year, d.month, d.day, 7, 45, tzinfo=IST).replace(day=max(1, d.day - 1)).isoformat(),
                "status": "completed",
                "vehicleId": "V07",
                "instructorId": "I02",
                "driverId": "L01",
                "driverName": "Rahul Sharma",
                "actualMinutes": 45,
                "consumed": True,
                "chargePaise": 0,
            },
            {
                "id": "B12",
                "learnerId": "L01",
                "enrollmentId": "E01",
                "kind": "road",
                "start": datetime(d.year, d.month, d.day, 7, 0, tzinfo=IST).isoformat(),
                "end": datetime(d.year, d.month, d.day, 7, 45, tzinfo=IST).isoformat(),
                "status": "booked",
                "vehicleId": "V07",
                "instructorId": "I02",
                "driverId": None,
                "driverName": None,
                "actualMinutes": None,
                "consumed": False,
                "chargePaise": 0,
                "pickup": "Flat 302, Baner Road, Pune",
            },
            {
                "id": "B13",
                "learnerId": "L02",
                "enrollmentId": "E02",
                "kind": "road",
                "start": datetime(d.year, d.month, d.day, 8, 0, tzinfo=IST).isoformat(),
                "end": datetime(d.year, d.month, d.day, 8, 30, tzinfo=IST).isoformat(),
                "status": "booked",
                "vehicleId": "S01",
                "instructorId": "I03",
                "driverId": None,
                "driverName": None,
                "actualMinutes": None,
                "consumed": False,
                "chargePaise": 0,
                "pickup": "Kothrud Depot, Pune",
            },
            {
                "id": "B14",
                "learnerId": "L04",
                "enrollmentId": "E04",
                "kind": "road",
                "start": (datetime(d.year, d.month, d.day, 9, 0, tzinfo=IST) - timedelta(days=2)).isoformat(),
                "end": (datetime(d.year, d.month, d.day, 9, 45, tzinfo=IST) - timedelta(days=2)).isoformat(),
                "status": "completed",
                "vehicleId": "V04",
                "instructorId": "I03",
                "driverId": "L04",
                "driverName": "Ananya Verma",
                "actualMinutes": 45,
                "consumed": True,
                "chargePaise": 0,
            },
            {
                "id": "B15",
                "learnerId": "L04",
                "enrollmentId": "E04",
                "kind": "road",
                "start": datetime(d.year, d.month, d.day, 10, 0, tzinfo=IST).isoformat(),
                "end": datetime(d.year, d.month, d.day, 10, 45, tzinfo=IST).isoformat(),
                "status": "booked",
                "vehicleId": "V07",
                "instructorId": "I04",
                "driverId": None,
                "driverName": None,
                "actualMinutes": None,
                "consumed": False,
                "chargePaise": 0,
                "pickup": "Aundh, Pune",
            },
        ]
        # Historical driving log for traffic fine lookup
        self.driving_history = [
            {
                "vehicleId": "V07",
                "start": (datetime(d.year, d.month, d.day, 7, 0, tzinfo=IST) - timedelta(days=5)).isoformat(),
                "end": (datetime(d.year, d.month, d.day, 7, 45, tzinfo=IST) - timedelta(days=5)).isoformat(),
                "lessonId": "B07",
                "learnerId": "L01",
                "learnerName": "Rahul Sharma",
                "instructorId": "I02",
                "instructorName": "Ramesh Joshi",
                "recordedDriverId": "L01",
                "recordedDriverName": "Rahul Sharma",
            },
            {
                "vehicleId": "V04",
                "start": (datetime(d.year, d.month, d.day, 9, 0, tzinfo=IST) - timedelta(days=2)).isoformat(),
                "end": (datetime(d.year, d.month, d.day, 9, 45, tzinfo=IST) - timedelta(days=2)).isoformat(),
                "lessonId": "B14",
                "learnerId": "L04",
                "learnerName": "Ananya Verma",
                "instructorId": "I03",
                "instructorName": "Kavita Deshpande",
                "recordedDriverId": "L04",
                "recordedDriverName": "Ananya Verma",
            },
        ]
        self.practical_progress = {
            "L01": {
                "learnerId": "L01",
                "completedRoadLessons": 11,
                "totalRoadLessons": 20,
                "weakSkills": ["Reverse Parking", "Hill Start"],
                "skills": {
                    "steering": 4,
                    "clutch": 3,
                    "braking": 4,
                    "gearChanges": 3,
                    "reverseParking": 2,
                    "hillStart": 2,
                },
                "latestComment": "Steering and braking steady; needs extra reverse parking and hill start drills.",
            },
            "L02": {
                "learnerId": "L02",
                "completedRoadLessons": 3,
                "totalRoadLessons": 10,
                "weakSkills": ["Balance in Traffic"],
                "skills": {"balance": 3, "braking": 4, "turns": 3},
                "latestComment": "Gaining confidence on scooter turns.",
            },
            "L04": {
                "learnerId": "L04",
                "completedRoadLessons": 18,
                "totalRoadLessons": 20,
                "weakSkills": [],
                "skills": {
                    "steering": 5,
                    "clutch": 4,
                    "braking": 5,
                    "gearChanges": 4,
                    "reverseParking": 4,
                    "hillStart": 4,
                },
                "latestComment": "Consistent control across all test maneuvers.",
            },
        }
        self.practised_vehicles = {
            "L01": "V07",
            "L02": "S01",
            "L04": "V04",
        }
        # Set up one busy RTO slot for testing conflicts
        self.busy_rto_slots = {
            ("V07", f"{(d + timedelta(days=5)).isoformat()}T10:00"),
        }

    def get_lessons(self, vehicle_id: str | None = None, learner_id: str | None = None) -> list[dict]:
        res = self.lessons
        if vehicle_id:
            res = [x for x in res if x["vehicleId"] == vehicle_id]
        if learner_id:
            res = [x for x in res if x["learnerId"] == learner_id]
        return res

    def get_practised_vehicle(self, learner_id: str) -> str | None:
        return self.practised_vehicles.get(learner_id)

    def get_practical_progress(self, learner_id: str) -> dict | None:
        return self.practical_progress.get(learner_id)

    def report_vehicle_disruption(self, disruption_id: str, vehicle_id: str, reason: str, reported_at: str) -> dict:
        if disruption_id in self._disruptions:
            return self._disruptions[disruption_id]

        affected = [l for l in self.lessons if l["vehicleId"] == vehicle_id and l["status"] == "booked"]
        reassigned = []
        needs_rebooking = []

        # Determine broken vehicle's type and find compatible available vehicles of the SAME type only
        broken_type = "scooter" if vehicle_id.upper().startswith("S") else "car"
        compatible_ids: list[str] = []
        try:
            from app.core.database import SessionLocal
            from app.features.support.models import Vehicle
            db = SessionLocal()
            try:
                broken_v = db.get(Vehicle, vehicle_id)
                if broken_v:
                    broken_type = broken_v.vehicle_type
                q = db.query(Vehicle).filter(
                    Vehicle.status == "available",
                    Vehicle.id != vehicle_id,
                    Vehicle.vehicle_type == broken_type,
                )
                if broken_type == "car":
                    q = q.filter(Vehicle.dual_control.is_(True))
                compatible_ids = [v.id for v in q.order_by(Vehicle.id.asc()).all()]
            finally:
                db.close()
        except Exception:
            compatible_ids = (
                [s for s in ("S02", "S03", "S04", "S05", "S06") if s != vehicle_id]
                if broken_type == "scooter"
                else [c for c in ("V02", "V05", "V01", "V04", "V06") if c != vehicle_id]
            )

        preferred = "S02" if broken_type == "scooter" else "V02"
        fallback_vehicle: str | None = (
            preferred if preferred in compatible_ids else (compatible_ids[0] if compatible_ids else None)
        )

        for idx, lesson in enumerate(affected):
            if idx == 0 and fallback_vehicle and vehicle_id != fallback_vehicle:
                lesson["vehicleId"] = fallback_vehicle
                reassigned.append(
                    {
                        "lessonId": lesson["id"],
                        "learnerId": lesson["learnerId"],
                        "instructorId": lesson["instructorId"],
                        "start": lesson["start"],
                        "end": lesson["end"],
                        "oldVehicleId": vehicle_id,
                        "newVehicleId": fallback_vehicle,
                        "status": "reassigned",
                    }
                )
            else:
                lesson["status"] = "needs_rebooking"
                needs_rebooking.append(
                    {
                        "lessonId": lesson["id"],
                        "learnerId": lesson["learnerId"],
                        "instructorId": lesson["instructorId"],
                        "start": lesson["start"],
                        "end": lesson["end"],
                        "oldVehicleId": vehicle_id,
                        "reason": f"No compatible free {broken_type} available for this time slot",
                        "status": "needs_rebooking",
                    }
                )

        result = {
            "disruptionId": disruption_id,
            "vehicleId": vehicle_id,
            "reason": reason,
            "reportedAt": reported_at,
            "reassignedLessons": reassigned,
            "needsRebookingLessons": needs_rebooking,
            "idempotentReplay": False,
        }
        self._disruptions[disruption_id] = {**result, "idempotentReplay": True}
        return result

    def notify_vehicle_status_change(self, vehicle_id: str, status: str) -> dict:
        return {"vehicleId": vehicle_id, "status": status, "acknowledged": True}

    def lookup_driver(self, vehicle_id: str, fine_datetime_iso: str) -> dict:
        try:
            target = datetime.fromisoformat(fine_datetime_iso.replace("Z", "+00:00"))
            if target.tzinfo is None:
                target = target.replace(tzinfo=IST)
        except ValueError:
            return {"status": "unknown", "reason": "Invalid fine timestamp", "matches": []}

        matches = []
        for entry in self.driving_history:
            if entry["vehicleId"] != vehicle_id:
                continue
            start = datetime.fromisoformat(entry["start"])
            end = datetime.fromisoformat(entry["end"])
            if start <= target < end:
                matches.append(entry)

        if len(matches) == 1:
            m = matches[0]
            return {
                "status": "matched",
                "lessonId": m["lessonId"],
                "learnerId": m["learnerId"],
                "learnerName": m["learnerName"],
                "instructorId": m["instructorId"],
                "instructorName": m["instructorName"],
                "actualDriverId": m["recordedDriverId"],
                "actualDriverName": m["recordedDriverName"],
                "matches": matches,
            }
        if len(matches) > 1:
            return {
                "status": "ambiguous",
                "reason": "Multiple overlapping driving logs found for this timestamp",
                "matches": matches,
            }
        return {
            "status": "unknown",
            "reason": "No recorded driving lesson matches this vehicle and timestamp",
            "matches": [],
        }

    def reserve_rto_vehicle(self, learner_id: str, vehicle_id: str, start_iso: str, end_iso: str, idempotency_key: str) -> dict:
        if idempotency_key in self._rto_bookings:
            return self._rto_bookings[idempotency_key]

        slot_key = (vehicle_id, start_iso[:16])
        if slot_key in self.busy_rto_slots:
            alt_vehicle = "V02" if vehicle_id != "V02" else "V05"
            alt_time = (datetime.fromisoformat(start_iso) + timedelta(hours=2)).isoformat()
            return {
                "confirmed": False,
                "conflict": True,
                "message": f"Vehicle {vehicle_id} is already reserved at {start_iso[:16]}.",
                "alternatives": [
                    {"vehicleId": vehicle_id, "start": alt_time, "label": f"Same car ({vehicle_id}) at +2h"},
                    {"vehicleId": alt_vehicle, "start": start_iso, "label": f"Alternate dual-control car ({alt_vehicle}) at same time"},
                ],
            }

        result = {
            "confirmed": True,
            "conflict": False,
            "bookingId": f"RTO-BK-{idempotency_key[:8].upper()}",
            "learnerId": learner_id,
            "vehicleId": vehicle_id,
            "start": start_iso,
            "end": end_iso,
            "message": f"Vehicle {vehicle_id} reserved for RTO driving test.",
        }
        self._rto_bookings[idempotency_key] = result
        return result
