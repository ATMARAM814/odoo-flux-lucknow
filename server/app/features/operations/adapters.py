"""Peer module adapters for Atharv (office) and Shantanu (fleet/notifications).

Switches cleanly via MOCK_PEERS env flag:
- MOCK_PEERS=true: uses deterministic synthetic fixtures matching Team_Integration.md.
- MOCK_PEERS=false: calls live HTTP endpoints. Never silently falls back to mock data.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any
import httpx

from app.core.config import get_settings
from app.core.errors import AppError

# Authoritative skill definitions for practical driving progress (Module 7)
CAR_SKILLS: list[dict[str, str]] = [
    {"code": "steering", "label": "Steering Control"},
    {"code": "clutch", "label": "Clutch Control"},
    {"code": "braking", "label": "Braking"},
    {"code": "gear_shift", "label": "Gear Shifting"},
    {"code": "reverse_parking", "label": "Reverse Parking"},
    {"code": "hill_start", "label": "Hill Start"},
    {"code": "observation", "label": "Observation"},
    {"code": "road_awareness", "label": "Road Awareness"},
    {"code": "traffic_rules", "label": "Traffic Rule Compliance"},
]

SCOOTER_SKILLS: list[dict[str, str]] = [
    {"code": "balance", "label": "Balance & Posture"},
    {"code": "throttle", "label": "Throttle Control"},
    {"code": "braking", "label": "Front/Rear Braking"},
    {"code": "turning", "label": "Turning & Figure-8"},
    {"code": "slow_speed", "label": "Slow-Speed Control"},
    {"code": "observation", "label": "Mirror & Shoulder Check"},
    {"code": "road_awareness", "label": "Road Awareness"},
    {"code": "traffic_rules", "label": "Traffic Rule Compliance"},
]


def get_skills_for_vehicle_type(vehicle_type: str) -> list[dict[str, str]]:
    return SCOOTER_SKILLS if vehicle_type == "scooter" else CAR_SKILLS


# Synthetic Office fixtures (owned by Atharv in production)
MOCK_LEARNERS: dict[str, dict[str, Any]] = {
    "L01": {
        "id": "L01",
        "name": "Rahul Sharma",
        "phone": "9822011101",
        "email": "rahul@firstgear.in",
        "pickup": "Flat 402, Shivajinagar, Pune",
        "pickupRequired": True,
        "preference": {"preferredGender": None, "preferredTime": "07:00"},
        "documentStatus": "verified",
        "hasLL": True,
        "hasDL": False,
        "linkedParentUserIds": ["U-P01"],
    },
    "L02": {
        "id": "L02",
        "name": "Priya Nair",
        "phone": "9822011102",
        "email": "priya@firstgear.in",
        "pickup": "Lane 6, Kothrud, Pune",
        "pickupRequired": False,
        "preference": {"preferredGender": "female", "preferredTime": "08:00"},
        "documentStatus": "verified",
        "hasLL": True,
        "linkedParentUserIds": [],
    },
    "L03": {
        "id": "L03",
        "name": "Aarav Mehta",
        "phone": "9822011103",
        "email": "aarav@firstgear.in",
        "pickup": "Baner Road, Pune",
        "pickupRequired": True,
        "preference": {"preferredGender": None, "preferredTime": "18:00"},
        "documentStatus": "missing",
        "hasLL": False,
        "linkedParentUserIds": [],
    },
    "L04": {
        "id": "L04",
        "name": "Neha Kulkarni",
        "phone": "9822011104",
        "email": "neha@firstgear.in",
        "pickup": "Aundh, Pune",
        "pickupRequired": True,
        "preference": {"preferredGender": "female", "preferredTime": "17:00"},
        "documentStatus": "verified",
        "hasLL": True,
        "linkedParentUserIds": [],
    },
    "L05": {
        "id": "L05",
        "name": "Rohan Deshpande",
        "phone": "9822011105",
        "email": "rohan@firstgear.in",
        "pickup": "Viman Nagar, Pune",
        "pickupRequired": False,
        "preference": {"preferredGender": None, "preferredTime": "07:00"},
        "documentStatus": "verified",
        "hasLL": True,
        "hasDL": True,
        "linkedParentUserIds": [],
    },
}

MOCK_ENROLLMENTS: dict[str, dict[str, Any]] = {
    "E01": {
        "id": "E01",
        "learnerId": "L01",
        "courseCode": "CAR_PLUS",
        "courseName": "Car + Licence",
        "vehicleType": "car",
        "includedLessons": 20,
        "durationMin": 45,
        "simulatorCount": 4,
        "extraPricePaise": 45000,
        "refresherPricePaise": 70000,
        "packagePricePaise": 1050000,
        "paidPaise": 525000,
        "status": "active",
    },
    "E02": {
        "id": "E02",
        "learnerId": "L02",
        "courseCode": "TWO",
        "courseName": "Two-Wheeler",
        "vehicleType": "scooter",
        "includedLessons": 10,
        "durationMin": 30,
        "simulatorCount": 0,
        "extraPricePaise": 35000,
        "refresherPricePaise": 70000,
        "packagePricePaise": 350000,
        "paidPaise": 350000,
        "status": "active",
    },
    "E04": {
        "id": "E04",
        "learnerId": "L04",
        "courseCode": "CAR",
        "courseName": "Car Learner",
        "vehicleType": "car",
        "includedLessons": 20,
        "durationMin": 45,
        "simulatorCount": 4,
        "extraPricePaise": 45000,
        "refresherPricePaise": 70000,
        "packagePricePaise": 750000,
        "paidPaise": 750000,
        "status": "active",
    },
    "E05": {
        "id": "E05",
        "learnerId": "L05",
        "courseCode": "REFRESH",
        "courseName": "Refresher",
        "vehicleType": "car",
        "includedLessons": 0,
        "durationMin": 60,
        "simulatorCount": 0,
        "extraPricePaise": 45000,
        "refresherPricePaise": 70000,
        "packagePricePaise": 70000,
        "paidPaise": 70000,
        "status": "active",
    },
}


def _build_mock_vehicles() -> dict[str, dict[str, Any]]:
    vehicles: dict[str, dict[str, Any]] = {}
    car_models = [
        ("V01", "MH12-FG-1001", "Maruti Swift (DC)", "available"),
        ("V02", "MH12-FG-1002", "Hyundai i10 Nios (DC)", "available"),
        ("V03", "MH12-FG-1003", "Maruti WagonR (DC)", "maintenance"),  # In service per demo fixture
        ("V04", "MH12-FG-1004", "Tata Tiago (DC)", "available"),
        ("V05", "MH12-FG-1005", "Hyundai Aura (DC)", "available"),
        ("V06", "MH12-FG-1006", "Maruti Alto K10 (DC)", "available"),
        ("V07", "MH12-FG-1007", "Maruti Swift (DC)", "available"),  # B12 assigned here
        ("V08", "MH12-FG-1008", "Tata Altroz (DC)", "available"),
        ("V09", "MH12-FG-1009", "Maruti Baleno (DC)", "available"),
        ("V10", "MH12-FG-1010", "Hyundai i20 (DC)", "available"),
        ("V11", "MH12-FG-1011", "Maruti Dzire (DC)", "available"),
        ("V12", "MH12-FG-1012", "Honda Amaze (DC)", "available"),
    ]
    for vid, reg, label, status in car_models:
        vehicles[vid] = {
            "id": vid,
            "regNo": reg,
            "label": label,
            "vehicleType": "car",
            "dualControl": True,
            "status": status,
        }
    scooter_models = [
        ("S01", "MH12-FG-2001", "Honda Activa 6G", "available"),
        ("S02", "MH12-FG-2002", "TVS Jupiter", "available"),
        ("S03", "MH12-FG-2003", "Suzuki Access 125", "available"),
        ("S04", "MH12-FG-2004", "Honda Dio", "available"),
        ("S05", "MH12-FG-2005", "TVS Ntorq", "available"),
        ("S06", "MH12-FG-2006", "Yamaha Fascino", "available"),
    ]
    for vid, reg, label, status in scooter_models:
        vehicles[vid] = {
            "id": vid,
            "regNo": reg,
            "label": label,
            "vehicleType": "scooter",
            "dualControl": False,
            "status": status,
        }
    return vehicles


MOCK_VEHICLES: dict[str, dict[str, Any]] = _build_mock_vehicles()


# In-memory event logs used in MOCK_PEERS=true mode for alerts & billing sync verification
@dataclass
class MockEventLogs:
    alerts: list[dict[str, Any]] = field(default_factory=list)
    cancelled_alert_keys: list[str] = field(default_factory=list)
    billing_charges: list[dict[str, Any]] = field(default_factory=list)

    def clear(self) -> None:
        self.alerts.clear()
        self.cancelled_alert_keys.clear()
        self.billing_charges.clear()


mock_event_logs = MockEventLogs()


class OfficeAdapter:
    """Adapter for Atharv's office module (learners, enrollments, parent links, billing sync)."""

    def __init__(self) -> None:
        self.settings = get_settings()

    def _use_integrated_office_db(self) -> bool:
        return not str(self.settings.database_url or "").startswith("sqlite")

    def _db_learner_dict(self, learner_id: str) -> dict[str, Any] | None:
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
                    "pickupRequired": bool(l.pickup_location),
                    "preference": {"preferredGender": l.instructor_preference, "preferredTime": l.preferred_time},
                    "documentStatus": l.document_status,
                    "hasLL": bool(l.has_ll),
                    "linkedParentUserIds": parent_ids,
                }
            finally:
                odb.close()
        except Exception:
            return None

    def get_learner(self, learner_id: str) -> dict[str, Any]:
        if self._use_integrated_office_db():
            try:
                from features.office.db import get_session_factory as get_office_session_factory
                from features.office.models import Learner as OfficeLearner, ParentLink

                with get_office_session_factory()() as db:
                    row = db.get(OfficeLearner, learner_id)
                    if row:
                        links = [
                            p.parent_user_id
                            for p in db.query(ParentLink).filter(ParentLink.learner_id == learner_id, ParentLink.verified.is_(True)).all()
                        ]
                        return {
                            "id": row.id,
                            "name": row.name,
                            "phone": row.phone,
                            "email": row.email,
                            "pickup": row.pickup_location or row.address or "",
                            "pickupRequired": bool(row.pickup_location),
                            "preference": {
                                "preferredGender": "female" if row.instructor_preference == "woman" else None,
                                "preferredTime": row.preferred_time or "07:00",
                            },
                            "documentStatus": row.document_status,
                            "hasLL": bool(row.has_ll),
                            "hasDL": bool(row.has_dl),
                            "linkedParentUserIds": links,
                        }
            except Exception:
                pass
        if self.settings.mock_peers:
            learner = MOCK_LEARNERS.get(learner_id)
            if learner:
                out = dict(learner)
                db_l = self._db_learner_dict(learner_id)
                if db_l:
                    merged_parents = list(dict.fromkeys((out.get("linkedParentUserIds") or []) + (db_l.get("linkedParentUserIds") or [])))
                    out["linkedParentUserIds"] = merged_parents
                return out
            db_l = self._db_learner_dict(learner_id)
            if db_l:
                return db_l
            raise AppError(404, "LEARNER_NOT_FOUND", f"Learner '{learner_id}' not found in office module")
        url = f"{self.settings.office_api_base_url}/learners/{learner_id}"
        return self._http_get(url)

    def list_learners(self) -> list[dict[str, Any]]:
        if self._use_integrated_office_db():
            try:
                from features.office.db import get_session_factory as get_office_session_factory
                from features.office.models import Learner as OfficeLearner, ParentLink

                with get_office_session_factory()() as db:
                    rows = db.query(OfficeLearner).order_by(OfficeLearner.id.asc()).all()
                    if rows:
                        all_links = db.query(ParentLink).filter(ParentLink.verified.is_(True)).all()
                        links_by_learner: dict[str, list[str]] = {}
                        for p in all_links:
                            links_by_learner.setdefault(p.learner_id, []).append(p.parent_user_id)
                        return [
                            {
                                "id": r.id,
                                "name": r.name,
                                "phone": r.phone,
                                "email": r.email,
                                "pickup": r.pickup_location or r.address or "",
                                "pickupRequired": bool(r.pickup_location),
                                "documentStatus": r.document_status,
                                "hasLL": bool(r.has_ll),
                                "hasDL": bool(r.has_dl),
                                "linkedParentUserIds": links_by_learner.get(r.id, []),
                            }
                            for r in rows
                        ]
            except Exception:
                pass
        if self.settings.mock_peers:
            by_id: dict[str, dict[str, Any]] = {k: dict(v) for k, v in MOCK_LEARNERS.items()}
            try:
                from features.office.db import get_session_factory
                from features.office.models import Learner as OfficeLearner
                odb = get_session_factory()()
                try:
                    for l in odb.query(OfficeLearner).all():
                        db_l = self._db_learner_dict(l.id)
                        if not db_l:
                            continue
                        if l.id in by_id:
                            merged = list(dict.fromkeys((by_id[l.id].get("linkedParentUserIds") or []) + db_l["linkedParentUserIds"]))
                            by_id[l.id]["linkedParentUserIds"] = merged
                        else:
                            by_id[l.id] = db_l
                finally:
                    odb.close()
            except Exception:
                pass
            return list(by_id.values())
        url = f"{self.settings.office_api_base_url}/learners"
        return self._http_get(url)

    def get_enrollment(self, enrollment_id: str) -> dict[str, Any]:
        if self._use_integrated_office_db():
            try:
                from features.office.db import get_session_factory as get_office_session_factory
                from features.office.models import Enrollment as OfficeEnrollment

                with get_office_session_factory()() as db:
                    e = db.get(OfficeEnrollment, enrollment_id)
                    if e:
                        return {
                            "id": e.id,
                            "learnerId": e.learner_id,
                            "courseCode": e.course_code,
                            "courseName": e.course_name_snapshot,
                            "vehicleType": e.vehicle_type,
                            "includedLessons": int(e.included_lessons or 0),
                            "durationMin": int(e.duration_min or 45),
                            "simulatorCount": int(e.simulator_count or 0),
                            "extraPricePaise": int(e.extra_price_paise or 45000),
                            "refresherPricePaise": 70000,
                            "packagePricePaise": int(e.price_paise_snapshot or 0),
                            "status": e.status,
                        }
            except Exception:
                pass
        if self.settings.mock_peers:
            enr = MOCK_ENROLLMENTS.get(enrollment_id)
            if enr:
                return dict(enr)
            try:
                from features.office.db import get_session_factory
                from features.office.models import Enrollment as OfficeEnrollment
                odb = get_session_factory()()
                try:
                    e = odb.get(OfficeEnrollment, enrollment_id)
                    if e:
                        return {
                            "id": e.id,
                            "learnerId": e.learner_id,
                            "courseCode": e.course_code,
                            "vehicleType": e.vehicle_type,
                            "includedLessons": e.included_lessons,
                            "durationMin": e.duration_min,
                            "simulatorCount": e.simulator_count,
                            "extraPricePaise": getattr(e, "extra_price_paise", None) or getattr(e, "extra_lesson_price_paise", 45000),
                            "status": e.status,
                        }
                finally:
                    odb.close()
            except Exception:
                pass
            raise AppError(404, "ENROLLMENT_NOT_FOUND", f"Enrollment '{enrollment_id}' not found")
        url = f"{self.settings.office_api_base_url}/enrollments/{enrollment_id}"
        return self._http_get(url)

    def list_enrollments_for_learner(self, learner_id: str) -> list[dict[str, Any]]:
        if self._use_integrated_office_db():
            try:
                from features.office.db import get_session_factory as get_office_session_factory
                from features.office.models import Enrollment as OfficeEnrollment

                with get_office_session_factory()() as db:
                    rows = db.query(OfficeEnrollment).filter(OfficeEnrollment.learner_id == learner_id).all()
                    return [
                        {
                            "id": e.id,
                            "learnerId": e.learner_id,
                            "courseCode": e.course_code,
                            "courseName": e.course_name_snapshot,
                            "vehicleType": e.vehicle_type,
                            "includedLessons": int(e.included_lessons or 0),
                            "durationMin": int(e.duration_min or 45),
                            "simulatorCount": int(e.simulator_count or 0),
                            "extraPricePaise": int(e.extra_price_paise or 45000),
                            "refresherPricePaise": 70000,
                            "packagePricePaise": int(e.price_paise_snapshot or 0),
                            "status": e.status,
                        }
                        for e in rows
                    ]
            except Exception:
                pass
        if self.settings.mock_peers:
            items = [dict(e) for e in MOCK_ENROLLMENTS.values() if e["learnerId"] == learner_id]
            if items:
                return items
            try:
                from features.office.db import get_session_factory
                from features.office.models import Enrollment as OfficeEnrollment
                odb = get_session_factory()()
                try:
                    rows = odb.query(OfficeEnrollment).filter(OfficeEnrollment.learner_id == learner_id).all()
                    return [
                        {
                            "id": e.id,
                            "learnerId": e.learner_id,
                            "courseCode": e.course_code,
                            "vehicleType": e.vehicle_type,
                            "includedLessons": e.included_lessons,
                            "durationMin": e.duration_min,
                            "simulatorCount": e.simulator_count,
                            "extraPricePaise": getattr(e, "extra_price_paise", None) or getattr(e, "extra_lesson_price_paise", 45000),
                            "status": e.status,
                        }
                        for e in rows
                    ]
                finally:
                    odb.close()
            except Exception:
                return []
        url = f"{self.settings.office_api_base_url}/enrollments?learnerId={learner_id}"
        return self._http_get(url)

    def is_parent_linked(self, parent_user_id: str, learner_id: str) -> bool:
        try:
            learner = self.get_learner(learner_id)
            return parent_user_id in (learner.get("linkedParentUserIds") or [])
        except AppError:
            return False

    def get_linked_learners_for_parent(self, parent_user_id: str) -> list[dict[str, Any]]:
        learners = self.list_learners()
        return [l for l in learners if parent_user_id in (l.get("linkedParentUserIds") or [])]

    def send_billable_lesson_charge(self, payload: dict[str, Any]) -> dict[str, Any]:
        if self.settings.mock_peers:
            # Idempotent by lessonId
            existing = next((c for c in mock_event_logs.billing_charges if c["lessonId"] == payload["lessonId"]), None)
            if existing:
                return existing
            record = {**payload, "billingSyncRef": f"BILL-SYNC-{payload['lessonId']}"}
            mock_event_logs.billing_charges.append(record)
            return record
        url = f"{self.settings.office_api_base_url}/billing/sync-lesson"
        return self._http_post(url, payload)

    def _http_get(self, url: str) -> Any:
        try:
            resp = httpx.get(url, timeout=5.0)
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPError as exc:
            raise AppError(502, "PEER_OFFICE_UNAVAILABLE", f"Office API failed: {exc}") from exc

    def _http_post(self, url: str, payload: dict[str, Any]) -> Any:
        try:
            resp = httpx.post(url, json=payload, timeout=5.0)
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPError as exc:
            raise AppError(502, "PEER_OFFICE_UNAVAILABLE", f"Office API POST failed: {exc}") from exc


class FleetAdapter:
    """Read-only adapter backed by live Supabase support_vehicles (real-time status sync)."""

    def __init__(self) -> None:
        self.settings = get_settings()

    @staticmethod
    def _to_dict(v: Any) -> dict[str, Any]:
        return {
            "id": v.id,
            "registrationNumber": v.registration_number,
            "vehicleType": v.vehicle_type,
            "manufacturer": v.manufacturer,
            "model": v.model,
            "label": f"{v.id} · {v.manufacturer} {v.model} ({v.registration_number})",
            "hasDualControls": bool(v.dual_control),
            "dualControl": bool(v.dual_control),
            "condition": v.condition,
            "status": v.status,
        }

    def _query_db_vehicles(self) -> list[dict[str, Any]] | None:
        try:
            from app.core.database import SessionLocal
            from app.features.support.models import Vehicle

            db = SessionLocal()
            try:
                rows = db.query(Vehicle).order_by(Vehicle.id).all()
                if rows:
                    return [self._to_dict(v) for v in rows]
                return []
            finally:
                db.close()
        except Exception:
            return None

    def list_vehicles(self, vehicle_type: str | None = None, only_available: bool = False) -> list[dict[str, Any]]:
        db_items = self._query_db_vehicles()
        if db_items is not None:
            items = db_items
        elif self.settings.mock_peers:
            items = [dict(v) for v in MOCK_VEHICLES.values()]
        else:
            url = f"{self.settings.fleet_api_base_url}/vehicles"
            try:
                resp = httpx.get(url, timeout=5.0)
                resp.raise_for_status()
                items = resp.json()
            except httpx.HTTPError as exc:
                raise AppError(502, "PEER_FLEET_UNAVAILABLE", f"Fleet API failed: {exc}") from exc
        if vehicle_type:
            items = [v for v in items if v["vehicleType"] == vehicle_type]
        if only_available:
            items = [v for v in items if v["status"] == "available"]
        return items

    def get_vehicle(self, vehicle_id: str) -> dict[str, Any]:
        try:
            from app.core.database import SessionLocal
            from app.features.support.models import Vehicle

            db = SessionLocal()
            try:
                v = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
                if v:
                    return self._to_dict(v)
            finally:
                db.close()
        except Exception:
            pass
        if self.settings.mock_peers:
            v = MOCK_VEHICLES.get(vehicle_id)
            if not v:
                raise AppError(404, "VEHICLE_NOT_FOUND", f"Vehicle '{vehicle_id}' not found in fleet module")
            return dict(v)
        url = f"{self.settings.fleet_api_base_url}/vehicles/{vehicle_id}"
        try:
            resp = httpx.get(url, timeout=5.0)
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPError as exc:
            raise AppError(502, "PEER_FLEET_UNAVAILABLE", f"Fleet API failed: {exc}") from exc


class NotificationAdapter:
    """Adapter for Shantanu's notifications/alerts API."""

    def __init__(self) -> None:
        self.settings = get_settings()

    def send_alert(
        self,
        *,
        dedupe_key: str,
        text: str,
        due_at: str,
        recipient_user_id: str | None = None,
        learner_id: str | None = None,
    ) -> dict[str, Any]:
        payload = {
            "recipientUserId": recipient_user_id,
            "learnerId": learner_id,
            "dedupeKey": dedupe_key,
            "text": text,
            "dueAt": due_at,
        }
        if self.settings.mock_peers:
            existing = next((a for a in mock_event_logs.alerts if a["dedupeKey"] == dedupe_key), None)
            if existing:
                return existing
            mock_event_logs.alerts.append(payload)
            return payload
        url = f"{self.settings.notifications_api_base_url}/alerts"
        try:
            resp = httpx.post(url, json=payload, timeout=5.0)
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPError as exc:
            raise AppError(502, "PEER_NOTIFICATION_UNAVAILABLE", f"Notification API failed: {exc}") from exc

    def cancel_alert(self, dedupe_key: str) -> None:
        if self.settings.mock_peers:
            if dedupe_key not in mock_event_logs.cancelled_alert_keys:
                mock_event_logs.cancelled_alert_keys.append(dedupe_key)
            mock_event_logs.alerts = [a for a in mock_event_logs.alerts if a["dedupeKey"] != dedupe_key]
            return
        url = f"{self.settings.notifications_api_base_url}/alerts/{dedupe_key}"
        try:
            httpx.delete(url, timeout=5.0)
        except httpx.HTTPError:
            pass
