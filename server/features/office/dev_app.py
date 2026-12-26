"""Standalone FastAPI dev harness for developing and testing the Office module independently.

Run with:
    .venv\\Scripts\\uvicorn server.features.office.dev_app:app --reload --port 8000
"""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .db import get_session_factory, init_db
from .errors import install_error_handlers
from .router import router as office_router
from .seed import seed_office_data


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    session = get_session_factory()()
    try:
        seed_office_data(session)
    finally:
        session.close()
    yield


def create_dev_app() -> FastAPI:
    app = FastAPI(
        title="FirstGear — Office Module API (feat/office-v2)",
        version="2.0.0",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    install_error_handlers(app)
    app.include_router(office_router)

    @app.get("/")
    def root():
        return {"app": "FirstGear Office API", "docs": "/docs", "health": "/api/v1/office/health"}

    return app


app = create_dev_app()
