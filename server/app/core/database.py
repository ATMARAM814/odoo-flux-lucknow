import os

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import settings

db_url = settings.database_url
is_supabase_pooler = "pooler.supabase.com" in db_url
if is_supabase_pooler and ":5432/" in db_url:
    # Always use Supabase Transaction Mode (port 6543) to avoid Session Mode's 15-client EMAXCONNSESSION limit.
    db_url = db_url.replace(":5432/", ":6543/", 1)

kwargs: dict = {"future": True}
if db_url.startswith("sqlite"):
    kwargs["connect_args"] = {"check_same_thread": False}
else:
    if is_supabase_pooler or ":6543/" in db_url:
        # PgBouncer transaction pooling requires disabling server-side prepared statements in psycopg3.
        kwargs["connect_args"] = {"prepare_threshold": None}
    if os.getenv("VERCEL"):
        # PgBouncer Transaction Mode (port 6543) handles pooling server-side;
        # NullPool prevents client-side QueuePool timeouts on parallel serverless requests.
        kwargs["poolclass"] = NullPool
    else:
        kwargs["pool_pre_ping"] = True
        kwargs["pool_size"] = 5
        kwargs["max_overflow"] = 10
        kwargs["pool_timeout"] = 15
        kwargs["pool_recycle"] = 180

engine = create_engine(db_url, **kwargs)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
