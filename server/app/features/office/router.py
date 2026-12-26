"""Unified FastAPI mount for Atharv's real Office module (/api/v1/office/*)."""
from pathlib import Path
import sys

# Ensure repo root is importable when uvicorn runs from server/
_REPO_ROOT = str(Path(__file__).resolve().parents[4])
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

from fastapi import APIRouter

from server.features.office.db import get_session_factory, init_db
from server.features.office.seed import seed_office_data

# Initialize Office tables and idempotent synthetic seed data on import
init_db()
with get_session_factory()() as _s:
    seed_office_data(_s)

# Placeholder router kept for backwards compatibility; main.py mounts server.features.office.router directly.
router = APIRouter(prefix="/office", tags=["office"])
