import httpx

from app.core.errors import AppError


class HttpOfficeAdapter:
    """Live HTTP adapter for Atharv's Office module (used when MOCK_PEERS=false)."""

    def __init__(self, base_url: str):
        self.base_url = base_url.rstrip("/")

    def _get(self, path: str, params: dict | None = None):
        try:
            with httpx.Client(timeout=5.0) as client:
                r = client.get(f"{self.base_url}{path}", params=params)
                if r.status_code == 404:
                    return None
                r.raise_for_status()
                return r.json()
        except httpx.HTTPError as exc:
            raise AppError(502, "OFFICE_PEER_UNAVAILABLE", f"Office API error: {exc}")

    def get_learner(self, learner_id: str) -> dict | None:
        return self._get(f"/learners/{learner_id}")

    def list_learners(self) -> list[dict]:
        return self._get("/learners") or []

    def get_enrollments(self, learner_id: str) -> list[dict]:
        return self._get("/enrollments", params={"learnerId": learner_id}) or []

    def get_outstanding_balance(self, learner_id: str) -> dict:
        data = self._get(f"/learners/{learner_id}/balance")
        if data is None:
            raise AppError(502, "OFFICE_PEER_UNAVAILABLE", f"Balance endpoint unavailable for {learner_id}")
        return data


class HttpOperationsAdapter:
    """Live HTTP adapter for Rutraj's Operations module (used when MOCK_PEERS=false)."""

    def __init__(self, base_url: str):
        self.base_url = base_url.rstrip("/")

    def _get(self, path: str, params: dict | None = None):
        try:
            with httpx.Client(timeout=5.0) as client:
                r = client.get(f"{self.base_url}{path}", params=params)
                if r.status_code == 404:
                    return None
                r.raise_for_status()
                return r.json()
        except httpx.HTTPError as exc:
            raise AppError(502, "OPERATIONS_PEER_UNAVAILABLE", f"Operations API error: {exc}")

    def _post(self, path: str, json_body: dict, headers: dict | None = None):
        try:
            with httpx.Client(timeout=8.0) as client:
                r = client.post(f"{self.base_url}{path}", json=json_body, headers=headers)
                if r.status_code == 409:
                    return {"confirmed": False, "conflict": True, "message": r.json().get("message", "Conflict")}
                r.raise_for_status()
                return r.json()
        except httpx.HTTPError as exc:
            raise AppError(502, "OPERATIONS_PEER_UNAVAILABLE", f"Operations API error: {exc}")

    def get_lessons(self, vehicle_id: str | None = None, learner_id: str | None = None) -> list[dict]:
        params = {}
        if vehicle_id:
            params["vehicleId"] = vehicle_id
        if learner_id:
            params["learnerId"] = learner_id
        return self._get("/lessons", params=params) or []

    def get_practised_vehicle(self, learner_id: str) -> str | None:
        lessons = self.get_lessons(learner_id=learner_id)
        completed = [l for l in lessons if l.get("status") == "completed" and l.get("vehicleId")]
        return completed[-1]["vehicleId"] if completed else None

    def get_practical_progress(self, learner_id: str) -> dict | None:
        return self._get(f"/progress/{learner_id}")

    def report_vehicle_disruption(self, disruption_id: str, vehicle_id: str, reason: str, reported_at: str) -> dict:
        return self._post(
            "/disruptions/vehicle",
            {
                "disruptionId": disruption_id,
                "vehicleId": vehicle_id,
                "reason": reason,
                "reportedAt": reported_at,
            },
            headers={"Idempotency-Key": disruption_id},
        )

    def notify_vehicle_status_change(self, vehicle_id: str, status: str) -> dict:
        return self._post("/vehicles/status", {"vehicleId": vehicle_id, "status": status})

    def lookup_driver(self, vehicle_id: str, fine_datetime_iso: str) -> dict:
        res = self._get("/driving-history/lookup", params={"vehicleId": vehicle_id, "at": fine_datetime_iso})
        return res or {"status": "unknown", "reason": "No matching record", "matches": []}

    def reserve_rto_vehicle(self, learner_id: str, vehicle_id: str, start_iso: str, end_iso: str, idempotency_key: str) -> dict:
        res = self._post(
            "/bookings",
            {
                "learnerId": learner_id,
                "enrollmentId": None,
                "kind": "rto",
                "start": start_iso,
                "end": end_iso,
                "vehicleId": vehicle_id,
                "instructorId": None,
                "pickup": None,
            },
            headers={"Idempotency-Key": idempotency_key},
        )
        if res.get("conflict"):
            return res
        return {"confirmed": True, "conflict": False, **res}
