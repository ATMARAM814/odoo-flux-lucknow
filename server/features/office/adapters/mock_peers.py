"""Deterministic synthetic peer fixtures matching Team_Integration.md.

Active only when MOCK_PEERS=true.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any, Optional
import uuid


def _ist(d: date, hh: int, mm: int) -> str:
    return f"{d.isoformat()}T{hh:02d}:{mm:02d}:00+05:30"


class MockPeerAdapter:
    source_name = "mock"

    def __init__(self, demo_date: Optional[date] = None):
        self.d = demo_date or date.today()
        self._instructors = [
            {"id": "I01", "name": "Ramesh Kulkarni", "hourlyRatePaise": 20000, "gender": "male", "status": "sick"},
            {"id": "I02", "name": "Vikram Deshmukh", "hourlyRatePaise": 20000, "gender": "male", "status": "active"},
            {"id": "I03", "name": "Sneha Joshi", "hourlyRatePaise": 22000, "gender": "female", "status": "active"},
            {"id": "I04", "name": "Ajay Patil", "hourlyRatePaise": 20000, "gender": "male", "status": "active"},
            {"id": "I05", "name": "Neha Gokhale", "hourlyRatePaise": 22000, "gender": "female", "status": "active"},
        ]
        self._lessons = self._build_lessons()
        self._fleet_costs = [
            {"vehicleId": "V01", "fuelPaise": 320000, "servicePaise": 150000, "otherPaise": 40000, "breakdownCount": 0},
            {"vehicleId": "V02", "fuelPaise": 285000, "servicePaise": 0, "otherPaise": 20000, "breakdownCount": 0},
            {"vehicleId": "V03", "fuelPaise": 190000, "servicePaise": 480000, "otherPaise": 30000, "breakdownCount": 1},
            {"vehicleId": "V07", "fuelPaise": 310000, "servicePaise": 250000, "otherPaise": 55000, "breakdownCount": 2},
            {"vehicleId": "S01", "fuelPaise": 85000, "servicePaise": 60000, "otherPaise": 10000, "breakdownCount": 0},
        ]
        self._summaries = {
            "L01": {
                "learnerId": "L01",
                "skills": {
                    "steering": 4,
                    "clutch": 3,
                    "braking": 4,
                    "gearChanges": 3,
                    "reverseParking": 2,
                    "hillStart": 2,
                },
                "mockBestPercent": 80,
                "mockLatestPercent": 80,
                "ready": True,
                "licenceStage": "waiting_period",
                "llIssueDate": (self.d - timedelta(days=35)).isoformat(),
                "llExpiryDate": (self.d + timedelta(days=145)).isoformat(),
                "nextTestDate": (self.d + timedelta(days=7)).isoformat(),
            },
            "L02": {
                "learnerId": "L02",
                "skills": {
                    "steering": 4,
                    "braking": 4,
                    "balance": 3,
                    "roadSigns": 4,
                },
                "mockBestPercent": 70,
                "mockLatestPercent": 70,
                "ready": False,
                "licenceStage": "ll_test_scheduled",
                "llIssueDate": None,
                "llExpiryDate": None,
                "nextTestDate": (self.d + timedelta(days=5)).isoformat(),
            },
        }
        # First attempts: 2 learners took first attempt, 1 passed + 1 failed (then passed on attempt 2) -> 50% first-try pass rate
        self._attempts = [
            {"learnerId": "L01", "attemptNo": 1, "testDate": (self.d - timedelta(days=2)).isoformat(), "result": "pass"},
            {"learnerId": "L04", "attemptNo": 1, "testDate": (self.d - timedelta(days=4)).isoformat(), "result": "fail"},
            {"learnerId": "L04", "attemptNo": 2, "testDate": (self.d - timedelta(days=1)).isoformat(), "result": "pass"},
        ]

    def _build_lessons(self) -> list[dict[str, Any]]:
        lessons: list[dict[str, Any]] = []
        # L01 Rahul: 11 completed road lessons (45 min each) + 1 booked B12 for D 07:00-07:45
        for i in range(1, 12):
            day = self.d - timedelta(days=12 - i)
            lessons.append({
                "id": f"B{i:02d}",
                "learnerId": "L01",
                "enrollmentId": "E01",
                "kind": "road",
                "start": _ist(day, 7, 0),
                "end": _ist(day, 7, 45),
                "status": "completed",
                "vehicleId": "V07",
                "instructorId": "I02",
                "actualMinutes": 45,
                "consumed": True,
                "chargePaise": 0,
            })
        # B12 upcoming lesson
        lessons.append({
            "id": "B12",
            "learnerId": "L01",
            "enrollmentId": "E01",
            "kind": "road",
            "start": _ist(self.d, 7, 0),
            "end": _ist(self.d, 7, 45),
            "status": "booked",
            "vehicleId": "V07",
            "instructorId": "I02",
            "actualMinutes": 0,
            "consumed": False,
            "chargePaise": 0,
        })
        # Completed extra lesson for L01 (billable at ₹450 = 45000 paise)
        lessons.append({
            "id": "EX01",
            "learnerId": "L01",
            "enrollmentId": "E01",
            "kind": "extra",
            "start": _ist(self.d - timedelta(days=1), 18, 0),
            "end": _ist(self.d - timedelta(days=1), 18, 45),
            "status": "completed",
            "vehicleId": "V02",
            "instructorId": "I02",
            "actualMinutes": 45,
            "consumed": False,
            "chargePaise": 45000,
        })
        # Cancelled lesson (must NOT count in instructor payroll)
        lessons.append({
            "id": "CXL01",
            "learnerId": "L01",
            "enrollmentId": "E01",
            "kind": "road",
            "start": _ist(self.d - timedelta(days=3), 9, 0),
            "end": _ist(self.d - timedelta(days=3), 9, 45),
            "status": "cancelled",
            "vehicleId": "V07",
            "instructorId": "I02",
            "actualMinutes": 0,
            "consumed": False,
            "chargePaise": 0,
        })
        # Non-teaching RTO reservation (must NOT count in instructor payroll)
        lessons.append({
            "id": "RTO01",
            "learnerId": "L01",
            "enrollmentId": "E01",
            "kind": "rto",
            "start": _ist(self.d - timedelta(days=2), 10, 0),
            "end": _ist(self.d - timedelta(days=2), 11, 0),
            "status": "completed",
            "vehicleId": "V07",
            "instructorId": "I02",
            "actualMinutes": 60,
            "consumed": False,
            "chargePaise": 0,
        })
        # L02 Priya: 4 completed scooter lessons with I03
        for i in range(1, 5):
            day = self.d - timedelta(days=5 - i)
            lessons.append({
                "id": f"P{i:02d}",
                "learnerId": "L02",
                "enrollmentId": "E02",
                "kind": "road",
                "start": _ist(day, 8, 0),
                "end": _ist(day, 8, 30),
                "status": "completed",
                "vehicleId": "S01",
                "instructorId": "I03",
                "actualMinutes": 30,
                "consumed": True,
                "chargePaise": 0,
            })
        # Completed refresher lesson for L04 (billable at ₹700 = 70000 paise)
        lessons.append({
            "id": "RF01",
            "learnerId": "L04",
            "enrollmentId": "E04",
            "kind": "refresher",
            "start": _ist(self.d - timedelta(days=2), 17, 0),
            "end": _ist(self.d - timedelta(days=2), 18, 0),
            "status": "completed",
            "vehicleId": "V01",
            "instructorId": "I04",
            "actualMinutes": 60,
            "consumed": False,
            "chargePaise": 70000,
        })
        return lessons

    def get_instructors(self) -> list[dict[str, Any]]:
        return [dict(i) for i in self._instructors]

    def get_lessons(
        self,
        learner_id: Optional[str] = None,
        enrollment_id: Optional[str] = None,
        from_date: Optional[date] = None,
        to_date: Optional[date] = None,
        instructor_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        rows = []
        for l in self._lessons:
            if learner_id and l["learnerId"] != learner_id:
                continue
            if enrollment_id and l["enrollmentId"] != enrollment_id:
                continue
            if instructor_id and l["instructorId"] != instructor_id:
                continue
            lesson_day = date.fromisoformat(l["start"][:10])
            if from_date and lesson_day < from_date:
                continue
            if to_date and lesson_day > to_date:
                continue
            rows.append(dict(l))
        return rows

    def request_trial_booking(self, payload: dict[str, Any]) -> dict[str, Any]:
        booking_id = f"TR-{uuid.uuid4().hex[:6].upper()}"
        return {
            "id": booking_id,
            "learnerId": payload.get("learnerId"),
            "enrollmentId": None,
            "kind": "trial",
            "start": payload.get("start"),
            "end": payload.get("end"),
            "status": "booked",
            "vehicleId": payload.get("vehicleId") or "V02",
            "instructorId": payload.get("instructorId") or "I02",
            "pickup": payload.get("pickup"),
            "mocked": True,
        }

    def get_fleet_costs(self, from_date: date, to_date: date) -> list[dict[str, Any]]:
        return [dict(c) for c in self._fleet_costs]

    def get_learning_summary(self, learner_id: str) -> dict[str, Any]:
        if learner_id in self._summaries:
            return dict(self._summaries[learner_id])
        return {
            "learnerId": learner_id,
            "skills": {},
            "mockBestPercent": None,
            "mockLatestPercent": None,
            "ready": False,
            "licenceStage": "documents_pending",
            "llIssueDate": None,
            "llExpiryDate": None,
            "nextTestDate": None,
        }

    def get_driving_attempts(self, from_date: date, to_date: date) -> list[dict[str, Any]]:
        out = []
        for a in self._attempts:
            td = date.fromisoformat(a["testDate"])
            if from_date <= td <= to_date:
                out.append(dict(a))
        return out

    def get_alerts(self, user_id: str) -> list[dict[str, Any]]:
        return [
            {
                "id": "AL01",
                "recipientUserId": user_id,
                "dedupeKey": f"mock-due-{self.d.isoformat()}",
                "text": "Reminder: L01 Rahul has pending balance ₹5,250 before upcoming RTO test.",
                "dueAt": f"{self.d.isoformat()}T08:00:00+05:30",
                "read": False,
            }
        ]
