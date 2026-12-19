from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean, CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Numeric, String,
    UniqueConstraint, false, func, text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.exercise import Exercise, utc_now

ACTIVE_WORKOUT_INDEX = "uq_workout_sessions_in_progress"


class WorkoutSession(Base):
    __tablename__ = "workout_sessions"
    __table_args__ = (
        UniqueConstraint("id", "owner_id"),
        CheckConstraint(
            "(status = 'in_progress' AND completed_at IS NULL) OR "
            "(status = 'completed' AND completed_at IS NOT NULL)",
            name="ck_workout_session_status",
        ),
        Index(
            ACTIVE_WORKOUT_INDEX, "owner_id", unique=True,
            sqlite_where=text("status = 'in_progress'"),
            postgresql_where=text("status = 'in_progress'"),
        ),
    )

    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(16), default="in_progress", server_default="in_progress")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, server_default=func.now(),
    )

    exercises: Mapped[list["WorkoutExercise"]] = relationship(
        back_populates="workout", cascade="all, delete-orphan", order_by="WorkoutExercise.position",
    )


class WorkoutExercise(Base):
    __tablename__ = "workout_exercises"
    __table_args__ = (
        UniqueConstraint("id", "owner_id"),
        ForeignKeyConstraint(("workout_session_id", "owner_id"), ("workout_sessions.id", "workout_sessions.owner_id"), ondelete="CASCADE"),
        ForeignKeyConstraint(("exercise_id", "owner_id"), ("exercises.id", "exercises.owner_id"), ondelete="RESTRICT"),
        UniqueConstraint("workout_session_id", "exercise_id"),
        UniqueConstraint("workout_session_id", "position"),
        CheckConstraint("position > 0", name="ck_workout_exercise_position"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    workout_session_id: Mapped[int] = mapped_column()
    exercise_id: Mapped[int] = mapped_column(index=True)
    owner_id: Mapped[int]
    position: Mapped[int]
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    @property
    def is_finished(self) -> bool:
        return self.finished_at is not None

    workout: Mapped[WorkoutSession] = relationship(back_populates="exercises")
    exercise: Mapped[Exercise] = relationship(
        primaryjoin="and_(foreign(WorkoutExercise.exercise_id) == Exercise.id, WorkoutExercise.owner_id == Exercise.owner_id)",
    )
    intervals: Mapped[list["WorkoutInterval"]] = relationship(cascade="all, delete-orphan", order_by="WorkoutInterval.id")
    sets: Mapped[list["WorkoutSet"]] = relationship(
        back_populates="workout_exercise", cascade="all, delete-orphan", order_by="WorkoutSet.set_number",
    )


class WorkoutSet(Base):
    __tablename__ = "workout_sets"
    __table_args__ = (
        UniqueConstraint("workout_exercise_id", "set_number"),
        CheckConstraint("set_number > 0", name="ck_workout_set_number"),
        CheckConstraint("weight >= 0", name="ck_workout_set_weight"),
        CheckConstraint("reps > 0", name="ck_workout_set_reps"),
        CheckConstraint(
            "(is_completed AND completed_at IS NOT NULL AND weight IS NOT NULL AND reps IS NOT NULL) OR "
            "(NOT is_completed AND completed_at IS NULL)",
            name="ck_workout_set_completion",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    workout_exercise_id: Mapped[int] = mapped_column(ForeignKey("workout_exercises.id", ondelete="CASCADE"))
    set_number: Mapped[int]
    weight: Mapped[Decimal | None] = mapped_column(Numeric(9, 2))
    reps: Mapped[int | None]
    is_completed: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    workout_exercise: Mapped[WorkoutExercise] = relationship(back_populates="sets")


class WorkoutInterval(Base):
    __tablename__ = "workout_intervals"
    __table_args__ = (
        ForeignKeyConstraint(("workout_exercise_id", "owner_id"), ("workout_exercises.id", "workout_exercises.owner_id"), ondelete="CASCADE"),
        UniqueConstraint("owner_id", "client_run_id"),
    )

    owner_id: Mapped[int]

    id: Mapped[int] = mapped_column(primary_key=True)
    workout_exercise_id: Mapped[int] = mapped_column(index=True)
    client_run_id: Mapped[str] = mapped_column(String(64))
    work_seconds: Mapped[int]
    rest_seconds: Mapped[int]
    planned_rounds: Mapped[int]
    completed_rounds: Mapped[int]
    elapsed_seconds: Mapped[int]
    weight: Mapped[Decimal | None] = mapped_column(Numeric(9, 2))
    completed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
