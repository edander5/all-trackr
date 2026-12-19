import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.api import auth, exercises, health, workout_stats, workouts
from app.core.auth import require_identity, require_origin
from app.core.config import settings
from app.db.session import SessionLocal, engine, prepare_database_directory
from app.models.account import Initialization

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    prepare_database_directory()
    try:
        if not settings.allow_http_dev and not settings.app_origin.startswith("https://"):
            raise RuntimeError("Configure TRACKER_APP_ORIGIN for HTTPS or explicitly enable loopback HTTP development.")
        with SessionLocal() as db:
            if db.get(Initialization, 1) is None:
                raise RuntimeError("Account setup is incomplete. Run the owner provisioning command.")
        yield
    finally:
        engine.dispose()


app = FastAPI(title="All-in-One Tracker API", lifespan=lifespan)
app.include_router(health.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
for router in (exercises.router, workouts.router, workout_stats.router):
    app.include_router(router, prefix="/api", dependencies=[Depends(require_origin), Depends(require_identity)])


class PrivateCacheControl:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        if scope["type"] != "http" or not path.startswith("/api/") or path == "/api/health":
            await self.app(scope, receive, send)
            return

        async def private_response(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["Cache-Control"] = "no-store"
            await send(message)

        await self.app(scope, receive, private_response)


app.add_middleware(PrivateCacheControl)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    if request.url.path.startswith("/api/auth/"):
        return JSONResponse(status_code=422, content={"detail": "Check the account fields and try again."})
    return await request_validation_exception_handler(request, exc)


@app.exception_handler(SQLAlchemyError)
async def database_error(_: Request, exc: SQLAlchemyError) -> JSONResponse:
    logger.error("Database operation failed (%s)", type(exc).__name__)
    return JSONResponse(status_code=500, content={"detail": "Database operation failed"})
