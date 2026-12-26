from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.auth_router import router as auth_router
from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.demo_data import seed_demo_users
from app.core.errors import register_exception_handlers
from app.core.schemas import now_ist
from app.features.office.router import router as office_router
from app.features.operations.router import router as operations_router
from app.features.support.router import router as support_router
from app.features.support.seed import seed_support_data


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_demo_users(db)
        seed_support_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="FirstGear Driving School Management System API",
    version="1.0.0",
    description="Modular ERP API for FirstGear Driving School (Pune). Support & Foundation domain by Shantanu.",
    lifespan=lifespan,
)

register_exception_handlers(app)

try:
    from server.features.office.errors import install_error_handlers as _install_office_errors
    _install_office_errors(app)
except Exception:
    pass

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/v1/health", tags=["health"])
def health_check():
    return {
        "status": "ok",
        "service": "firstgear-api",
        "timezone": settings.timezone,
        "mockPeers": settings.mock_peers,
        "timestamp": now_ist().isoformat(),
    }


app.include_router(auth_router, prefix="/api/v1")
try:
    from server.features.office.router import router as _real_office_router
    app.include_router(_real_office_router)
except Exception:
    app.include_router(office_router, prefix="/api/v1")
app.include_router(operations_router, prefix="/api/v1")
app.include_router(support_router, prefix="/api/v1")
