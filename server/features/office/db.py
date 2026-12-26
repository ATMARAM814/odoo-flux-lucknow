"""Database engine, session factory, and declarative Base for the Office module."""
from __future__ import annotations

import os
from collections.abc import Generator
from typing import Optional

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

from .config import get_settings


class OfficeBase(DeclarativeBase):
    """Base class for all office_* ORM tables."""


_engine: Optional[Engine] = None
_SessionLocal: Optional[sessionmaker[Session]] = None


def create_office_engine(database_url: str) -> Engine:
    is_sqlite = database_url.startswith("sqlite")
    is_supabase_pooler = "pooler.supabase.com" in database_url
    if is_supabase_pooler and ":5432/" in database_url:
        # Always use Supabase Transaction Mode (port 6543) to avoid Session Mode's 15-client EMAXCONNSESSION limit.
        database_url = database_url.replace(":5432/", ":6543/", 1)

    if is_sqlite:
        connect_args: dict = {"check_same_thread": False}
    elif is_supabase_pooler or ":6543/" in database_url:
        connect_args = {"prepare_threshold": None}
    else:
        connect_args = {}

    kwargs: dict = {"connect_args": connect_args, "future": True}
    if not is_sqlite and os.getenv("VERCEL"):
        # PgBouncer Transaction Mode (port 6543) handles pooling server-side;
        # NullPool prevents client-side QueuePool timeouts on parallel serverless requests.
        kwargs["poolclass"] = NullPool
    elif not is_sqlite:
        kwargs["pool_pre_ping"] = True
        kwargs["pool_size"] = 5
        kwargs["max_overflow"] = 10
        kwargs["pool_timeout"] = 15
        kwargs["pool_recycle"] = 180
    engine = create_engine(database_url, **kwargs)
    if is_sqlite:
        @event.listens_for(engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    return engine


def init_db(database_url: Optional[str] = None) -> Engine:
    global _engine, _SessionLocal
    url = database_url or get_settings().database_url
    shared_engine: Optional[Engine] = None
    if database_url is None and not url.startswith("sqlite"):
        try:
            from app.core.config import settings as core_settings
            from app.core.database import engine as core_engine
            if core_settings.database_url == url:
                shared_engine = core_engine
        except Exception:
            shared_engine = None
    _engine = shared_engine or create_office_engine(url)
    _SessionLocal = sessionmaker(bind=_engine, autocommit=False, autoflush=False, expire_on_commit=False)
    # Import models before create_all
    from . import models  # noqa: F401
    if not os.getenv("VERCEL"):
        OfficeBase.metadata.create_all(bind=_engine)
    return _engine


def get_engine() -> Engine:
    if _engine is None:
        return init_db()
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    if _SessionLocal is None:
        init_db()
    assert _SessionLocal is not None
    return _SessionLocal


def get_db() -> Generator[Session, None, None]:
    session = get_session_factory()()
    try:
        yield session
    finally:
        session.close()
