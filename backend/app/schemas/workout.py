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


class IntervalInput(BaseModel):
    client_run_id: Annotated[str, Field(min_length=1, max_length=64)]
    work_seconds: Annotated[int, Field(strict=True, ge=1, le=3600)]
    rest_seconds: Annotated[int, Field(strict=True, ge=1, le=3600)]
    planned_rounds: Annotated[int, Field(strict=True, ge=1, le=999)]
    completed_rounds: Reps
    elapsed_seconds: Reps
    weight: Weight | None = None

    @model_validator(mode="after")
    def check_rounds(self):
        cycle = self.work_seconds + self.rest_seconds
        if (self.elapsed_seconds > cycle * self.planned_rounds or
                (self.elapsed_seconds + self.rest_seconds) // cycle != self.completed_rounds):
            raise ValueError("Elapsed time does not match completed rounds")
        return self


class IntervalResponse(IntervalInput):
    model_config = ConfigDict(from_attributes=True)
    id: int
    completed_at: UtcTimestamp


class WorkoutExerciseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    exercise_id: int
    position: int
    is_finished: bool
    finished_at: UtcTimestamp | None
    exercise: LibraryExerciseResponse
    intervals: list[IntervalResponse]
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
