from datetime import datetime, timezone

from sqlalchemy import DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column, validates

from app.db.base import Base

MAX_EXERCISE_NAME_LENGTH = 120


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Exercise(Base):
    __tablename__ = "exercises"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(MAX_EXERCISE_NAME_LENGTH))
    # Casefolding supports Unicode names independently of database collation.
    name_key: Mapped[str] = mapped_column(String(MAX_EXERCISE_NAME_LENGTH * 3), unique=True)
    muscle_group: Mapped[str] = mapped_column(String(32))
    equipment: Mapped[str | None] = mapped_column(String(32))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, server_default=func.now(),
    )

    @validates("name")
    def normalize_name(self, _: str, name: str) -> str:
        name = name.strip()
        self.name_key = name.casefold()
        return name
