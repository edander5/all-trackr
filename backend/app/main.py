import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.api import exercises, health, workout_stats, workouts
from app.core.config import settings
from app.db.session import engine, prepare_database_directory

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    prepare_database_directory()
    try:
        yield
    finally:
        engine.dispose()


app = FastAPI(title="All-in-One Tracker API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
)
app.include_router(health.router, prefix="/api")
app.include_router(exercises.router, prefix="/api")
app.include_router(workouts.router, prefix="/api")
app.include_router(workout_stats.router, prefix="/api")


@app.exception_handler(SQLAlchemyError)
async def database_error(_: Request, exc: SQLAlchemyError) -> JSONResponse:
    logger.error("Database operation failed", exc_info=exc)
    return JSONResponse(status_code=500, content={"detail": "Database operation failed"})
