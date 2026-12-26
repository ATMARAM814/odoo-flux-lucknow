"""Live HTTP adapters for Rutraj (operations) and Shantanu (support).

Aligned with the pushed team branches:
- origin/feat/operations-v2 -> /api/v1/operations/* (instructors, lessons, bookings)
- origin/feat/support-v2    -> /api/v1/support/*    (fleet-costs, summary, attempts, alerts)

Used when MOCK_PEERS=false. Raises PeerAdapterError on failure rather than
silently falling back to synthetic data.
"""
from __future__ import annotations

from datetime import date
from typing import Any, Optional

import httpx

from . import PeerAdapterError


class LivePeerAdapter:
    source_name = "live"

    def __init__(self, operations_base: str, support_base: str, timeout: float = 5.0):
        self.operations_base = operations_base.rstrip("/")
        self.support_base = support_base.rstrip("/")
        self.timeout = timeout

    def _get(self, url: str, params: Optional[dict[str, Any]] = None) -> Any:
        try:
            with httpx.Client(timeout=self.timeout) as client:
                resp = client.get(url, params=params)
                resp.raise_for_status()
                return resp.json()
        except Exception as exc:
            raise PeerAdapterError(f"Peer GET {url} failed: {exc}") from exc

    def _post(self, url: str, payload: dict[str, Any]) -> Any:
        try:
            with httpx.Client(timeout=self.timeout) as client:
                resp = client.post(url, json=payload)
                resp.raise_for_status()
                return resp.json()
        except Exception as exc:
            raise PeerAdapterError(f"Peer POST {url} failed: {exc}") from exc

    # --- Operations (Rutraj: /api/v1/operations/*) ---
    def get_instructors(self) -> list[dict[str, Any]]:
        return self._get(f"{self.operations_base}/instructors")

    def get_lessons(
        self,
        learner_id: Optional[str] = None,
        enrollment_id: Optional[str] = None,
        from_date: Optional[date] = None,
        to_date: Optional[date] = None,
        instructor_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        params: dict[str, Any] = {}
        if learner_id:
            params["learnerId"] = learner_id
        if enrollment_id:
            params["enrollmentId"] = enrollment_id
        if from_date:
            params["from"] = from_date.isoformat()
        if to_date:
            params["to"] = to_date.isoformat()
        if instructor_id:
            params["instructorId"] = instructor_id
        return self._get(f"{self.operations_base}/lessons", params=params)

    def request_trial_booking(self, payload: dict[str, Any]) -> dict[str, Any]:
        return self._post(f"{self.operations_base}/bookings", payload)

    # --- Support (Shantanu: /api/v1/support/*) ---
    def get_fleet_costs(self, from_date: date, to_date: date) -> list[dict[str, Any]]:
        params = {"from": from_date.isoformat(), "to": to_date.isoformat()}
        return self._get(f"{self.support_base}/fleet-costs", params=params)

    def get_learning_summary(self, learner_id: str) -> dict[str, Any]:
        return self._get(f"{self.support_base}/summary/{learner_id}")

    def get_driving_attempts(self, from_date: date, to_date: date) -> list[dict[str, Any]]:
        params = {"from": from_date.isoformat(), "to": to_date.isoformat()}
        return self._get(f"{self.support_base}/attempts", params=params)

    def get_alerts(self, user_id: str) -> list[dict[str, Any]]:
        return self._get(f"{self.support_base}/alerts", params={"recipientUserId": user_id})
