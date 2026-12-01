from datetime import datetime, timezone
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints, model_validator

from app.schemas.exercise import Equipment, MuscleGroup, trim_name

WorkoutStatus = Literal["in_progress", "completed"]
WorkoutName = Annotated[str, StringConstraints(min_length=1, max_length=120), BeforeValidator(trim_name)]
Weight = Annotated[Decimal, Field(ge=0, max_digits=9, decimal_places=2)]
Reps = Annotated[int, Field(strict=True, gt=0, le=2_147_483_647)]


def as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


UtcTimestamp = Annotated[datetime, AfterValidator(as_utc)]


class WorkoutNameInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: WorkoutName


class WorkoutExerciseCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    exercise_id: Annotated[int, Field(strict=True, gt=0, le=2_147_483_647)]


class WorkoutExerciseUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_finished: Annotated[bool, Field(strict=True)]


class WorkoutSetValues(BaseModel):
    model_config = ConfigDict(extra="forbid")

    weight: Weight | None = None
    reps: Reps | None = None


class WorkoutSetCreate(WorkoutSetValues):
    is_completed: Annotated[bool, Field(strict=True)] = False

    @model_validator(mode="after")
    def require_completed_values(self):
        if self.is_completed and (self.weight is None or self.reps is None):
            raise ValueError("Enter weight and reps to complete the set. Use 0 lbs for bodyweight.")
        return self


class WorkoutSetUpdate(WorkoutSetValues):
    is_completed: Annotated[bool, Field(strict=True)] = False


class WorkoutSetResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    set_number: int
    weight: Decimal | None
    reps: int | None
    is_completed: bool
    completed_at: UtcTimestamp | None


class LibraryExerciseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    muscle_group: MuscleGroup
    equipment: Equipment | None


class WorkoutExerciseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    exercise_id: int
    position: int
    is_finished: bool
    finished_at: UtcTimestamp | None
    exercise: LibraryExerciseResponse
    sets: list[WorkoutSetResponse]


class WorkoutResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    status: WorkoutStatus
    started_at: UtcTimestamp
    completed_at: UtcTimestamp | None
    created_at: UtcTimestamp
    updated_at: UtcTimestamp


class WorkoutSummary(WorkoutResponse):
    exercise_count: int
    completed_set_count: int


class WorkoutDetail(WorkoutResponse):
    exercises: list[WorkoutExerciseResponse]
