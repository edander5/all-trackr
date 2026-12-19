from collections.abc import Iterator
from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine, URL, make_url
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

url = make_url(settings.database_url)


def make_engine(database_url: str | URL) -> Engine:
    engine = create_engine(database_url, hide_parameters=True)
    if engine.dialect.name == "sqlite":
        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")
    return engine


engine = make_engine(url)
SessionLocal = sessionmaker(bind=engine)


def prepare_database_directory() -> None:
    if (
        url.get_backend_name() == "sqlite"
        and url.database not in (None, "", ":memory:")
        and not (url.database.startswith("file:") and url.query.get("uri") == "true")
    ):
        Path(url.database).parent.mkdir(parents=True, exist_ok=True)


def get_session() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session
