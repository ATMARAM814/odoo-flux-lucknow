import logging
import os
import time
from contextlib import asynccontextmanager

import jwt
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

logger = logging.getLogger("firstgear.perf")

from app.core.auth_router import router as auth_router
from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.demo_data import seed_demo_users
from app.core.errors import register_exception_handlers
from app.core.schemas import now_ist
from app.core.security import CurrentUser
from app.features.operations import models as operations_models  # noqa: F401
from app.features.operations.router import router as operations_router
from app.features.operations.seed import seed_operations
from app.features.support import models as support_models  # noqa: F401
from app.features.support.router import router as support_router
from app.features.support.seed import seed_support_data
from features.office.db import get_session_factory as get_office_session_factory
from features.office.db import init_db as init_office_db
from features.office.errors import OfficeError
from features.office.router import router as office_router
from features.office.seed import seed_office_data


@asynccontextmanager
async def lifespan(_app: FastAPI):
    is_vercel = bool(os.getenv("VERCEL"))
    if is_vercel:
        # Tables and demo seed data already exist in Supabase PostgreSQL.
        # Configure the Office session factory without blocking cold starts on DDL/seeds.
        init_office_db(settings.database_url)
    else:
        # Initialize shared tables (core + operations + support)
        Base.metadata.create_all(bind=engine)
        db = SessionLocal()
        try:
            seed_demo_users(db)
            seed_support_data(db)
            seed_operations(db)
        finally:
            db.close()

        # Initialize and seed Office tables inside the SAME DATABASE_URL
        init_office_db(settings.database_url)
        office_db = get_office_session_factory()()
        try:
            seed_office_data(office_db)
        finally:
            office_db.close()

    yield


app = FastAPI(
    title="FirstGear Driving School Management System API",
    version="1.0.0",
    description="Unified ERP API for FirstGear Driving School (Office, Operations, and Support modules).",
    lifespan=lifespan,
)

register_exception_handlers(app)

@app.exception_handler(OfficeError)
async def office_error_handler(_request: Request, exc: OfficeError):
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": exc.code, "message": exc.message},
    )

app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_timing_middleware(request: Request, call_next):
    t0 = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.1f}"
    if elapsed_ms >= 500.0 and request.url.path.startswith("/api/"):
        logger.warning(
            "slow_request method=%s path=%s status=%s duration_ms=%.1f",
            request.method,
            request.url.path,
            response.status_code,
            elapsed_ms,
        )
    return response


@app.middleware("http")
async def attach_jwt_user_state(request: Request, call_next):
    """Populate request.state.user when a valid shared JWT is supplied so all modules share auth."""
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        if token and not token.startswith("demo:"):
            try:
                payload = jwt.decode(
                    token,
                    settings.jwt_secret,
                    algorithms=[settings.jwt_algorithm],
                )
                request.state.user = CurrentUser(
                    user_id=payload.get("sub", ""),
                    email=payload.get("email", ""),
                    name=payload.get("name", ""),
                    role=payload.get("role", "learner"),
                    learner_id=payload.get("learnerId"),
                    instructor_id=payload.get("instructorId"),
                    linked_learner_ids=payload.get("linkedLearnerIds") or [],
                )
            except jwt.PyJWTError:
                pass
    return await call_next(request)


@app.get("/api/v1/health", tags=["health"])
def health_check():
    return {
        "status": "ok",
        "service": "firstgear-api",
        "modules": ["auth", "office", "operations", "support"],
        "timezone": settings.timezone,
        "mockPeers": settings.mock_peers,
        "timestamp": now_ist().isoformat(),
    }


app.include_router(auth_router, prefix="/api/v1")
app.include_router(office_router)  # already carries prefix="/api/v1/office"
app.include_router(operations_router, prefix="/api/v1")
app.include_router(support_router, prefix="/api/v1")
