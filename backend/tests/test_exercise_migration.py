from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from app.db import session


@pytest.fixture
def engine(tmp_path):
    database = session.make_engine(f"sqlite:///{tmp_path / 'migration.sqlite3'}")
    yield database
    database.dispose()


@pytest.fixture
def migration(engine, monkeypatch):
    monkeypatch.setattr(session, "engine", engine)
    monkeypatch.setattr(session, "url", engine.url)
    return Config(Path(__file__).resolve().parents[1] / "alembic.ini")


def test_fresh_library_has_defaults_and_accepts_custom_exercises(migration, request_api):
    command.upgrade(migration, "head")
    command.current(migration, check_heads=True)

    response = request_api("GET")
    assert response.status_code == 200
    assert {exercise["name"] for exercise in response.json()} == {
        "Barbell Bench Press", "Incline Barbell Bench Press",
        "Dumbbell Bench Press", "Incline Dumbbell Bench Press",
        "Dumbbell Shoulder Press", "Push-Ups", "Pull-Ups", "Leg Press",
        "Dumbbell Curl", "Lat Pulldown", "Seated Cable Row", "Dumbbell Row", "Machine Row",
    }
    response = request_api("GET", params={"search": "pulldown", "muscle_group": "Back"})
    assert [(item["name"], item["equipment"]) for item in response.json()] == [
        ("Lat Pulldown", "Cable"),
    ]
    assert request_api("POST", json={"name": "Plank", "muscle_group": "Core"}).status_code == 201


def test_upgrade_and_downgrade_preserve_existing_exercises_and_workouts(migration, engine):
    command.upgrade(migration, "0003")
    with engine.begin() as connection:
        connection.exec_driver_sql(
            "INSERT INTO exercises (id, name, name_key, muscle_group, equipment) VALUES "
            "(10, 'PUSH-UPS', 'push-ups', 'Triceps', NULL), (20, 'Plank', 'plank', 'Core', 'Bodyweight')"
        )
        connection.exec_driver_sql("INSERT INTO workout_sessions (id, name) VALUES (1, 'Workout')")
        connection.exec_driver_sql(
            "INSERT INTO workout_exercises (workout_session_id, exercise_id, position) VALUES (1, 10, 1)"
        )

    def verify_records():
        with engine.connect() as connection:
            assert connection.exec_driver_sql("SELECT count(*) FROM exercises").scalar_one() == 14
            assert connection.exec_driver_sql(
                "SELECT id, name, muscle_group, equipment FROM exercises WHERE id IN (10, 20) ORDER BY id"
            ).all() == [(10, "PUSH-UPS", "Triceps", None), (20, "Plank", "Core", "Bodyweight")]
            assert connection.exec_driver_sql("SELECT exercise_id FROM workout_exercises").scalar_one() == 10

    command.upgrade(migration, "head")
    verify_records()
    command.downgrade(migration, "0003")
    verify_records()
    command.upgrade(migration, "head")
    verify_records()
