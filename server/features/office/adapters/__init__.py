"""Peer adapter interface & factory (MOCK_PEERS=true/false).

Never silently falls back to mock data when MOCK_PEERS=false.
"""
from __future__ import annotations

from datetime import date
from typing import Any, Optional, Protocol

from ..config import get_settings


class PeerAdapterError(RuntimeError):
    """Raised when a live peer API fails."""


class PeerAdapter(Protocol):
    source_name: str

    def get_instructors(self) -> list[dict[str, Any]]: ...
    def get_lessons(
        self,
        learner_id: Optional[str] = None,
        enrollment_id: Optional[str] = None,
        from_date: Optional[date] = None,
        to_date: Optional[date] = None,
        instructor_id: Optional[str] = None,
    ) -> list[dict[str, Any]]: ...
    def request_trial_booking(self, payload: dict[str, Any]) -> dict[str, Any]: ...
    def get_fleet_costs(self, from_date: date, to_date: date) -> list[dict[str, Any]]: ...
    def get_learning_summary(self, learner_id: str) -> dict[str, Any]: ...
    def get_driving_attempts(self, from_date: date, to_date: date) -> list[dict[str, Any]]: ...
    def get_alerts(self, user_id: str) -> list[dict[str, Any]]: ...


def get_peer_adapter() -> PeerAdapter:
    settings = get_settings()
    if settings.mock_peers:
        from .mock_peers import MockPeerAdapter
        return MockPeerAdapter(settings.demo_date)
    from .live_peers import LivePeerAdapter
    return LivePeerAdapter(
        operations_base=settings.operations_api_base,
        learning_base=settings.learning_api_base,
        timeout=settings.peer_timeout_seconds,
    )
