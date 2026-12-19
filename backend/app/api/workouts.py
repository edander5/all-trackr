from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.auth import CurrentUser, Database
from app.models.exercise import Exercise, utc_now
from app.models.workout import ACTIVE_WORKOUT_INDEX, WorkoutInterval, WorkoutExercise, WorkoutSession, WorkoutSet
from app.schemas.workout import (
    IntervalInput, IntervalResponse, WorkoutDetail, WorkoutExerciseCreate, WorkoutExerciseResponse, WorkoutExerciseUpdate, WorkoutNameInput,
    WorkoutResponse, WorkoutSetCreate, WorkoutSetResponse, WorkoutSetUpdate, WorkoutStatus,
    WorkoutSummary,
)

router = APIRouter(prefix="/workouts", tags=["Workouts"])
ACTIVE_CONFLICT = "A workout is already in progress. Continue it from Workouts."


def get_workout(db: Session, workout_id: int, owner_id: int) -> WorkoutSession:
    workout = db.scalar(select(WorkoutSession).where(WorkoutSession.id == workout_id, WorkoutSession.owner_id == owner_id))
    if workout is None:
        raise HTTPException(404, "Workout not found")
    return workout


def lock_active_workout(db: Session, workout_id: int, owner_id: int) -> None:
    # Take the write lock before reading child rows or allocating positions.
    # A concurrent finish cannot overtake an edit or be overtaken by one.
    result = db.execute(
        update(WorkoutSession)
        .where(WorkoutSession.id == workout_id, WorkoutSession.owner_id == owner_id, WorkoutSession.status == "in_progress")
        .values(updated_at=utc_now())
    )
    if not result.rowcount:
        get_workout(db, workout_id, owner_id)
        raise HTTPException(409, "This workout is already completed")


def get_workout_exercise(db: Session, workout_id: int, exercise_id: int) -> WorkoutExercise:
    exercise = db.scalar(select(WorkoutExercise).where(
        WorkoutExercise.id == exercise_id, WorkoutExercise.workout_session_id == workout_id,
    ))
    if exercise is None:
        raise HTTPException(404, "Exercise not found in this workout")
    return exercise


def get_editable_exercise(db: Session, workout_id: int, exercise_id: int) -> WorkoutExercise:
    entry = get_workout_exercise(db, workout_id, exercise_id)
    if entry.is_finished:
        raise HTTPException(409, "Reopen this exercise before changing it or its sets")
    return entry


def get_workout_set(db: Session, exercise_id: int, set_id: int) -> WorkoutSet:
    workout_set = db.scalar(select(WorkoutSet).where(
        WorkoutSet.id == set_id, WorkoutSet.workout_exercise_id == exercise_id,
    ))
    if workout_set is None:
        raise HTTPException(404, "Set not found for this workout exercise")
    return workout_set


@router.post("", response_model=WorkoutResponse, status_code=201)
def create_workout(payload: WorkoutNameInput, db: Database, user: CurrentUser):
    workout = WorkoutSession(owner_id=user.user_id, name=payload.name)
    db.add(workout)
    try:
        db.flush()
        result = WorkoutResponse.model_validate(workout)
        db.commit()
    except IntegrityError as error:
        db.rollback()
        constraint = getattr(getattr(error.orig, "diag", None), "constraint_name", None)
        if constraint == ACTIVE_WORKOUT_INDEX or (
            db.get_bind().dialect.name == "sqlite"
            and str(error.orig) == "UNIQUE constraint failed: workout_sessions.owner_id"
        ):
            raise HTTPException(409, ACTIVE_CONFLICT) from None
        raise
    return result


@router.get("", response_model=list[WorkoutSummary])
def list_workouts(db: Database, user: CurrentUser, status: WorkoutStatus | None = None):
    exercise_count = select(func.count()).where(
        WorkoutExercise.workout_session_id == WorkoutSession.id,
    ).correlate(WorkoutSession).scalar_subquery()
    completed_count = select(func.count()).select_from(WorkoutSet).join(WorkoutExercise).where(
        WorkoutExercise.workout_session_id == WorkoutSession.id, WorkoutSet.is_completed.is_(True),
    ).correlate(WorkoutSession).scalar_subquery()
    query = select(WorkoutSession, exercise_count, completed_count).where(
        WorkoutSession.owner_id == user.user_id,
    ).order_by(
        WorkoutSession.started_at.desc(), WorkoutSession.id.desc(),
    )
    if status is not None:
        query = query.where(WorkoutSession.status == status)
    return [
        WorkoutSummary(**WorkoutResponse.model_validate(workout).model_dump(),
                       exercise_count=exercises, completed_set_count=completed)
        for workout, exercises, completed in db.execute(query)
    ]


@router.get("/{workout_id}", response_model=WorkoutDetail)
def workout_detail(workout_id: int, db: Database, user: CurrentUser):
    workout = db.scalars(
        select(WorkoutSession).where(
            WorkoutSession.id == workout_id, WorkoutSession.owner_id == user.user_id,
        ).options(
            joinedload(WorkoutSession.exercises).joinedload(WorkoutExercise.exercise),
            joinedload(WorkoutSession.exercises).joinedload(WorkoutExercise.sets),
            joinedload(WorkoutSession.exercises).selectinload(WorkoutExercise.intervals),
        )
    ).unique().one_or_none()
    if workout is None:
        raise HTTPException(404, "Workout not found")
    return workout


@router.patch("/{workout_id}", response_model=WorkoutResponse)
def rename_workout(workout_id: int, payload: WorkoutNameInput, db: Database, user: CurrentUser):
    lock_active_workout(db, workout_id, user.user_id)
    workout = get_workout(db, workout_id, user.user_id)
    workout.name = payload.name
    db.flush()
    result = WorkoutResponse.model_validate(workout)
    db.commit()
    return result


@router.delete("/{workout_id}", status_code=204)
def delete_workout(workout_id: int, db: Database, user: CurrentUser) -> Response:
    result = db.execute(delete(WorkoutSession).where(
        WorkoutSession.id == workout_id, WorkoutSession.owner_id == user.user_id, WorkoutSession.status == "completed",
    ))
    if not result.rowcount:
        get_workout(db, workout_id, user.user_id)
        raise HTTPException(409, "Only completed workouts can be deleted")
    db.commit()
    return Response(status_code=204)


@router.post("/{workout_id}/exercises", response_model=WorkoutExerciseResponse, status_code=201)
def add_exercise(workout_id: int, payload: WorkoutExerciseCreate, db: Database, user: CurrentUser):
    lock_active_workout(db, workout_id, user.user_id)
    exercise = db.scalar(select(Exercise).where(Exercise.id == payload.exercise_id, Exercise.owner_id == user.user_id).with_for_update(
        read=True, key_share=True,
    ))
    if exercise is None:
        raise HTTPException(404, "Exercise not found in the library")
    if db.scalar(select(WorkoutExercise.id).where(
        WorkoutExercise.workout_session_id == workout_id, WorkoutExercise.exercise_id == exercise.id,
    )) is not None:
        raise HTTPException(409, "This exercise is already in the workout")
    position = db.scalar(select(func.max(WorkoutExercise.position)).where(
        WorkoutExercise.workout_session_id == workout_id,
    ))
    entry = WorkoutExercise(owner_id=user.user_id, workout_session_id=workout_id, exercise=exercise, position=(position or 0) + 1)
    db.add(entry)
    db.flush()
    result = WorkoutExerciseResponse.model_validate(entry)
    db.commit()
    return result


@router.patch("/{workout_id}/exercises/{workout_exercise_id}", response_model=WorkoutExerciseResponse)
def update_exercise(workout_id: int, workout_exercise_id: int, payload: WorkoutExerciseUpdate, db: Database, user: CurrentUser):
    lock_active_workout(db, workout_id, user.user_id)
    entry = get_workout_exercise(db, workout_id, workout_exercise_id)
    if payload.is_finished == entry.is_finished:
        result = WorkoutExerciseResponse.model_validate(entry)
        db.rollback()
        return result
    if payload.is_finished:
        completed_set = db.scalar(select(WorkoutSet.id).where(
            WorkoutSet.workout_exercise_id == entry.id, WorkoutSet.is_completed.is_(True),
        ).limit(1))
        if completed_set is None and not entry.intervals:
            raise HTTPException(409, "Complete at least one set or interval before finishing this exercise")
        entry.finished_at = utc_now()
    else:
        entry.finished_at = None
    result = WorkoutExerciseResponse.model_validate(entry)
    db.commit()
    return result


@router.delete("/{workout_id}/exercises/{workout_exercise_id}", status_code=204)
def remove_exercise(workout_id: int, workout_exercise_id: int, db: Database, user: CurrentUser) -> Response:
    lock_active_workout(db, workout_id, user.user_id)
    db.delete(get_editable_exercise(db, workout_id, workout_exercise_id))
    db.commit()
    return Response(status_code=204)


@router.post("/{workout_id}/exercises/{workout_exercise_id}/sets", response_model=WorkoutSetResponse, status_code=201)
def add_set(workout_id: int, workout_exercise_id: int, db: Database, user: CurrentUser, payload: WorkoutSetCreate | None = None):
    lock_active_workout(db, workout_id, user.user_id)
    entry = get_editable_exercise(db, workout_id, workout_exercise_id)
    number = db.scalar(select(func.max(WorkoutSet.set_number)).where(WorkoutSet.workout_exercise_id == entry.id))
    values = payload or WorkoutSetCreate()
    workout_set = WorkoutSet(
        workout_exercise_id=entry.id, set_number=(number or 0) + 1,
        **values.model_dump(), completed_at=utc_now() if values.is_completed else None,
    )
    db.add(workout_set)
    db.flush()
    db.refresh(workout_set)
    result = WorkoutSetResponse.model_validate(workout_set)
    db.commit()
    return result


@router.patch("/{workout_id}/exercises/{workout_exercise_id}/sets/{set_id}", response_model=WorkoutSetResponse)
def edit_set(workout_id: int, workout_exercise_id: int, set_id: int, payload: WorkoutSetUpdate, db: Database, user: CurrentUser):
    lock_active_workout(db, workout_id, user.user_id)
    entry = get_editable_exercise(db, workout_id, workout_exercise_id)
    workout_set = get_workout_set(db, entry.id, set_id)
    was_completed = workout_set.is_completed
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(workout_set, field, value)
    if workout_set.is_completed:
        if workout_set.weight is None or workout_set.reps is None:
            raise HTTPException(409, "Enter weight and reps before completing the set. Use 0 lbs for bodyweight.")
        if not was_completed:
            workout_set.completed_at = utc_now()
    else:
        workout_set.completed_at = None
    db.flush()
    db.refresh(workout_set)
    result = WorkoutSetResponse.model_validate(workout_set)
    db.commit()
    return result


@router.delete("/{workout_id}/exercises/{workout_exercise_id}/sets/{set_id}", status_code=204)
def remove_set(workout_id: int, workout_exercise_id: int, set_id: int, db: Database, user: CurrentUser) -> Response:
    lock_active_workout(db, workout_id, user.user_id)
    entry = get_editable_exercise(db, workout_id, workout_exercise_id)
    workout_set = get_workout_set(db, entry.id, set_id)
    removed_number = workout_set.set_number
    db.delete(workout_set)
    remaining = db.scalars(select(WorkoutSet).where(
        WorkoutSet.workout_exercise_id == entry.id, WorkoutSet.set_number > removed_number,
    ).order_by(WorkoutSet.set_number)).all()
    # Shift from lowest to highest so each destination is already vacant.
    for remaining_set in remaining:
        remaining_set.set_number -= 1
        db.flush()
    db.commit()
    return Response(status_code=204)


@router.post("/{workout_id}/finish", response_model=WorkoutResponse)
def finish_workout(workout_id: int, db: Database, user: CurrentUser):
    lock_active_workout(db, workout_id, user.user_id)
    has_completed_set = db.scalar(select(WorkoutSet.id).join(WorkoutExercise).where(
        WorkoutExercise.workout_session_id == workout_id, WorkoutSet.is_completed.is_(True),
    ).limit(1))
    if has_completed_set is None and not db.scalar(
        select(WorkoutExercise.id).where(WorkoutExercise.workout_session_id == workout_id,
                                         WorkoutExercise.intervals.any()).limit(1)
    ):
        raise HTTPException(409, "Complete at least one set or interval before finishing the workout")
    workout = get_workout(db, workout_id, user.user_id)
    workout.status = "completed"
    workout.completed_at = utc_now()
    db.flush()
    result = WorkoutResponse.model_validate(workout)
    db.commit()
    return result


@router.post("/{workout_id}/exercises/{entry_id}/intervals", response_model=IntervalResponse, status_code=201)
def save_interval(workout_id: int, entry_id: int, payload: IntervalInput, db: Database, user: CurrentUser, finish: bool = False):
    lock_active_workout(db, workout_id, user.user_id)
    entry = get_workout_exercise(db, workout_id, entry_id)
    row = db.scalar(select(WorkoutInterval).where(WorkoutInterval.client_run_id == payload.client_run_id, WorkoutInterval.owner_id == user.user_id))
    if row:
        if row.workout_exercise_id != entry_id or IntervalInput.model_validate(row, from_attributes=True) != payload:
            raise HTTPException(409, "This timer was already saved with different details")
    else:
        if entry.is_finished:
            raise HTTPException(409, "Reopen this exercise first")
        row = WorkoutInterval(owner_id=user.user_id, workout_exercise_id=entry_id, **payload.model_dump())
        db.add(row)
    if finish and not entry.is_finished:
        entry.finished_at = utc_now()
    db.flush()
    result = IntervalResponse.model_validate(row)
    db.commit()
    return result


@router.delete("/{workout_id}/exercises/{entry_id}/intervals/{interval_id}", status_code=204)
def delete_interval(workout_id: int, entry_id: int, interval_id: int, db: Database, user: CurrentUser):
    lock_active_workout(db, workout_id, user.user_id)
    get_editable_exercise(db, workout_id, entry_id)
    row = db.get(WorkoutInterval, interval_id)
    if not row or row.workout_exercise_id != entry_id:
        raise HTTPException(404, "Interval not found")
    db.delete(row)
    db.commit()
    return Response(status_code=204)
