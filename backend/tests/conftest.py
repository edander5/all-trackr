import asyncio
from time import time

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.orm import Session

from app.core.auth import attempts, digest, hash_password
from app.db.base import Base
from app.db.session import get_session, make_engine
from app.main import app
from app.models.account import Initialization, LoginSession, User

OWNER_PASSWORD = "Owner fixture passphrase"
OWNER_TOKEN = "a" * 43
OWNER_CONTEXT = "owner-session-context"
ORIGIN = "https://tracker.test"


@pytest.fixture(scope="session")
def owner_hash():
    return hash_password(OWNER_PASSWORD)


@pytest.fixture
def engine(tmp_path, owner_hash):
    engine = make_engine(f"sqlite:///{tmp_path / 'test.sqlite3'}")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add(User(id=1, email="owner@example.test", password_hash=owner_hash))
        db.flush()
        db.add(Initialization(id=1, owner_id=1))
        db.add(LoginSession(digest=digest(OWNER_TOKEN), context=OWNER_CONTEXT, user_id=1, expires_at=int(time()) + 3600))
        db.commit()
    yield engine
    engine.dispose()


@pytest.fixture
def api_for(monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "app_origin", ORIGIN)
    monkeypatch.setattr(settings, "allow_http_dev", False)
    attempts.clear()

    def factory(engine):
        def test_session():
            with Session(engine) as session:
                yield session

        app.dependency_overrides[get_session] = test_session

        def send(method, path="/api/exercises", *, account=(OWNER_TOKEN, OWNER_CONTEXT), headers=None, **kwargs):
            async def request():
                async with AsyncClient(transport=ASGITransport(app=app), base_url=ORIGIN) as client:
                    defaults = {"Origin": ORIGIN}
                    if account:
                        token, context = account
                        client.cookies.set(settings.session_cookie, token)
                        defaults["X-Tracker-Session"] = context
                    return await client.request(method, path, headers={**defaults, **(headers or {})}, **kwargs)

            return asyncio.run(request())
        return send

    try:
        yield factory
    finally:
        app.dependency_overrides.pop(get_session, None)
        attempts.clear()


@pytest.fixture
def request_api(engine, api_for):
    return api_for(engine)
