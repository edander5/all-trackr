import asyncio

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.orm import Session

from app.db.base import Base
from app.db.session import get_session, make_engine
from app.main import app


@pytest.fixture
def engine(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'test.sqlite3'}")
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def request_api(engine):
    def test_session():
        with Session(engine) as session:
            yield session

    def send(method, path="/api/exercises", **kwargs):
        async def request():
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                return await client.request(method, path, **kwargs)

        return asyncio.run(request())

    app.dependency_overrides[get_session] = test_session
    try:
        yield send
    finally:
        app.dependency_overrides.pop(get_session)
