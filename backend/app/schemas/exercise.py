from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, StringConstraints, field_validator

from app.models.exercise import MAX_EXERCISE_NAME_LENGTH

MuscleGroup = Literal["Chest", "Back", "Shoulders", "Biceps", "Triceps", "Legs", "Core", "Other"]
Equipment = Literal["Barbell", "Dumbbell", "Machine", "Cable", "Bodyweight", "Kettlebell", "Other"]


def trim_name(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


ExerciseName = Annotated[
    str, StringConstraints(min_length=1, max_length=MAX_EXERCISE_NAME_LENGTH), BeforeValidator(trim_name)
]


class ExerciseCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: ExerciseName
    muscle_group: MuscleGroup
    equipment: Equipment | None = None


class ExerciseUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: ExerciseName | None = None
    muscle_group: MuscleGroup | None = None
    equipment: Equipment | None = None

    @field_validator("name", "muscle_group")
    @classmethod
    def required_when_present(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("This field cannot be null")
        return value


class ExerciseResponse(ExerciseCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at")
    @classmethod
    def timestamps_in_utc(cls, value: datetime) -> datetime:
        # SQLite returns naive datetimes for values stored in UTC.
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)
