"""Pytest fixtures providing an isolated SQLite DB and authenticated clients per role."""
from __future__ import annotations

import os
import tempfile
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.database import Base, get_db
from app.core.demo_data import DEMO_USERS, seed_demo_users
from app.core.models import User
from app.core.security import create_access_token
from app.core.time_utils import demo_day_date_str
from app.features.operations import models as _ops_models  # noqa: F401
from app.features.operations.adapters import MOCK_VEHICLES, mock_event_logs
from app.features.operations.seed import seed_operations
from app.main import app


@pytest.fixture()
def test_db():
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    url = f"sqlite:///{path}"
    eng = create_engine(url, connect_args={"check_same_thread": False, "timeout": 30})

    @event.listens_for(eng, "connect")
    def _pragma(conn, _rec):
        cur = conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON;")
        cur.execute("PRAGMA journal_mode=WAL;")
        cur.execute("PRAGMA busy_timeout=5000;")
        cur.close()

    Base.metadata.create_all(bind=eng)
    TestingSession = sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)
    db = TestingSession()
    seed_demo_users(db)
    # Add extra instructor test user U-I04 used for handover test
    if not db.get(User, "U-I04"):
        db.add(
            User(
                id="U-I04",
                email="i04@firstgear.in",
                name="Suresh Patil",
                role="instructor",
                password_hash="test",
                instructor_id="I04",
            )
        )
        db.commit()
    seed_operations(db)
    mock_event_logs.clear()
    # Ensure baseline mock vehicle statuses are clean
    for vid, v in MOCK_VEHICLES.items():
        v["status"] = "maintenance" if vid == "V03" else "available"

    try:
        yield db, TestingSession
    finally:
        db.close()
        eng.dispose()
        if os.path.exists(path):
            try:
                os.remove(path)
            except OSError:
                pass


@pytest.fixture()
def client(test_db):
    _db, TestingSession = test_db

    def _override_get_db():
        s = TestingSession()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as tc:
        yield tc
    app.dependency_overrides.clear()


def auth_headers(user_id: str) -> dict[str, str]:
    row = next((u for u in DEMO_USERS if u["id"] == user_id), None)
    if row:
        user = User(
            id=row["id"],
            email=row["email"],
            name=row["name"],
            role=row["role"],
            password_hash="test",
            learner_id=row.get("learner_id"),
            instructor_id=row.get("instructor_id"),
            linked_learner_ids=row.get("linked_learner_ids"),
        )
    else:
        user = User(
            id=user_id,
            email=f"{user_id.lower()}@firstgear.in",
            name=user_id,
            role="instructor",
            password_hash="test",
            instructor_id="I04",
        )
    token = create_access_token(user)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def demo_date() -> str:
    return demo_day_date_str(0)
