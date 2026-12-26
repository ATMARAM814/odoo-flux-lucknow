from __future__ import annotations

from pathlib import Path
import sys
import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.features.office.db import get_db, create_office_engine
from server.features.office.db import OfficeBase
from server.features.office.dev_app import create_dev_app
from server.features.office.seed import seed_office_data
from sqlalchemy.orm import sessionmaker


@pytest.fixture()
def client(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "test_office.db"
    upload_dir = tmp_path / "uploads"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")
    monkeypatch.setenv("OFFICE_UPLOAD_DIR", str(upload_dir))
    monkeypatch.setenv("MOCK_PEERS", "true")

    engine = create_office_engine(f"sqlite:///{db_file}")
    TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)
    from server.features.office import models  # noqa: F401
    OfficeBase.metadata.create_all(bind=engine)

    with TestingSession() as s:
        seed_office_data(s)

    app = create_dev_app()

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c


STAFF = {"X-User-Id": "U_STAFF"}
ADMIN = {"X-User-Id": "U_ADMIN"}
PARENT_P01 = {"X-User-Id": "P01"}
LEARNER_L01 = {"X-User-Id": "U_L01"}
LEARNER_L02 = {"X-User-Id": "U_L02"}
MECHANIC = {"X-User-Id": "U_MECH"}
