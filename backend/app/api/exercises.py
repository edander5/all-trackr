from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, Database
from app.models.exercise import Exercise
from app.models.workout import WorkoutExercise
from app.schemas.exercise import ExerciseCreate, ExerciseResponse, ExerciseUpdate, MuscleGroup

router = APIRouter(prefix="/exercises", tags=["Exercises"])


def find_exercise(exercise_id: int, db: Session, owner_id: int) -> Exercise:
    exercise = db.scalar(select(Exercise).where(Exercise.id == exercise_id, Exercise.owner_id == owner_id))
    if exercise is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Exercise not found")
    return exercise


def check_name_available(db: Session, name_key: str, exercise_id: int | None, owner_id: int) -> None:
    existing_id = db.scalar(select(Exercise.id).where(Exercise.name_key == name_key, Exercise.owner_id == owner_id))
    if existing_id is not None and existing_id != exercise_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "An exercise with this name already exists")


def save_exercise(db: Session, exercise: Exercise) -> Exercise:
    name_key, exercise_id, owner_id = exercise.name_key, exercise.id, exercise.owner_id
    check_name_available(db, name_key, exercise_id, owner_id)
    db.add(exercise)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        # A different request can claim the name between validation and commit.
        check_name_available(db, name_key, exercise_id, owner_id)
        raise

    db.refresh(exercise)
    return exercise


@router.get("", response_model=list[ExerciseResponse])
def list_exercises(db: Database, user: CurrentUser, search: str = "", muscle_group: MuscleGroup | None = None):
    query = select(Exercise).where(Exercise.owner_id == user.user_id).order_by(Exercise.name_key)
    if search := search.strip():
        query = query.where(Exercise.name_key.contains(search.casefold(), autoescape=True))
    if muscle_group is not None:
        query = query.where(Exercise.muscle_group == muscle_group)
    return db.scalars(query).all()


@router.get("/{exercise_id}", response_model=ExerciseResponse)
def get_exercise(exercise_id: int, db: Database, user: CurrentUser):
    return find_exercise(exercise_id, db, user.user_id)


@router.post("", response_model=ExerciseResponse, status_code=status.HTTP_201_CREATED)
def create_exercise(payload: ExerciseCreate, db: Database, user: CurrentUser):
    return save_exercise(db, Exercise(owner_id=user.user_id, **payload.model_dump()))


@router.patch("/{exercise_id}", response_model=ExerciseResponse)
def update_exercise(exercise_id: int, payload: ExerciseUpdate, db: Database, user: CurrentUser):
    exercise = find_exercise(exercise_id, db, user.user_id)
    # Check and save the new name before any lookup can autoflush pending edits.
    with db.no_autoflush:
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(exercise, field, value)
        return save_exercise(db, exercise)


@router.delete("/{exercise_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_exercise(exercise_id: int, db: Database, user: CurrentUser) -> Response:
    exercise = find_exercise(exercise_id, db, user.user_id)
    conflict = "This exercise is used in workout history or an active workout and cannot be deleted."

    def is_used() -> bool:
        return db.scalar(select(WorkoutExercise.id).where(
            WorkoutExercise.exercise_id == exercise_id, WorkoutExercise.owner_id == user.user_id,
        ).limit(1)) is not None

    if is_used():
        raise HTTPException(409, conflict)
    db.delete(exercise)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if is_used():
            raise HTTPException(409, conflict) from None
        raise
    return Response(status_code=status.HTTP_204_NO_CONTENT)
