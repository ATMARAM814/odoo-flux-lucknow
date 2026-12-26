"""Configuration for the Office module.

Supports both PostgreSQL (production/team integration) and SQLite (fast local dev/tests)
via DATABASE_URL. Defaults to SQLite only when DATABASE_URL is not provided.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from datetime import date, datetime
from zoneinfo import ZoneInfo

_IST = ZoneInfo("Asia/Kolkata")


def _today_ist() -> date:
    return datetime.now(_IST).date()
from pathlib import Path


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _default_database_url() -> str:
    env_url = os.getenv("DATABASE_URL")
    if env_url:
        return env_url
    try:
        from app.core.config import settings as core_settings
        if core_settings.database_url:
            return core_settings.database_url
    except Exception:
        pass
    return "sqlite:///./office_dev.db"


@dataclass
class OfficeSettings:
    database_url: str = field(default_factory=_default_database_url)
    mock_peers: bool = field(default_factory=lambda: _env_bool("MOCK_PEERS", True))
    operations_api_base: str = field(
        default_factory=lambda: os.getenv(
            "OPERATIONS_API_URL",
            os.getenv("OPERATIONS_API_BASE", "http://127.0.0.1:8000/api/v1/operations"),
        )
    )
    support_api_base: str = field(
        default_factory=lambda: os.getenv(
            "SUPPORT_API_URL",
            os.getenv(
                "SUPPORT_API_BASE",
                os.getenv("LEARNING_API_BASE", "http://127.0.0.1:8000/api/v1/support"),
            ),
        )
    )
    upload_dir: Path = field(
        default_factory=lambda: Path(os.getenv("OFFICE_UPLOAD_DIR", "./office_uploads")).resolve()
    )
    default_gst_rate_bps: int = field(
        default_factory=lambda: int(os.getenv("OFFICE_GST_RATE_BPS", "1800"))  # 18.00%
    )
    default_gst_inclusive: bool = field(
        default_factory=lambda: _env_bool("OFFICE_GST_INCLUSIVE", False)
    )
    default_extra_lesson_price_paise: int = field(
        default_factory=lambda: int(os.getenv("OFFICE_EXTRA_LESSON_PRICE_PAISE", "45000"))  # ₹450
    )
    timezone_name: str = "Asia/Kolkata"
    timezone_offset: str = "+05:30"
    demo_date: date = field(
        default_factory=lambda: date.fromisoformat(
            os.getenv("DEMO_DATE", _today_ist().isoformat())
        )
    )
    max_upload_bytes: int = 5 * 1024 * 1024  # 5 MB
    peer_timeout_seconds: float = float(os.getenv("PEER_TIMEOUT_SECONDS", "5.0"))


def get_settings() -> OfficeSettings:
    return OfficeSettings()
