import runpy
from pathlib import Path
from time import time

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import event, inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.cli import create_owner
from app.core.auth import digest
from app.db import session
from app.models.account import LoginSession
from conftest import OWNER_CONTEXT, OWNER_TOKEN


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


def test_fresh_library_has_defaults_and_accepts_custom_exercises(migration, engine, owner_hash, api_for):
    command.upgrade(migration, "0005")
    create_owner("owner@example.test", owner_hash, engine)
    with Session(engine) as db:
        db.add(LoginSession(digest=digest(OWNER_TOKEN), context=OWNER_CONTEXT, user_id=1, expires_at=int(time()) + 3600))
        db.commit()
    request_api = api_for(engine)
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

    command.upgrade(migration, "0005")
    verify_records()
    command.downgrade(migration, "0003")
    verify_records()
    command.upgrade(migration, "0005")
    verify_records()


def test_legacy_backup_migration_rollback_and_owner_assignment(migration, engine, owner_hash, api_for, tmp_path):
    command.upgrade(migration, "0005")
    with pytest.raises(RuntimeError, match="create-owner"):
        command.upgrade(migration, "head")

    backup = runpy.run_path(str(Path(__file__).resolve().parents[2] / "scripts" / "backup_sqlite.py"))["backup"]
    snapshot = tmp_path / "legacy-backup.sqlite3"
    fields = {
        "exercises": "id, name, name_key, muscle_group, equipment, created_at, updated_at",
        "workout_sessions": "id, name, status, started_at, completed_at, created_at, updated_at",
        "workout_exercises": "id, workout_session_id, exercise_id, position, finished_at",
        "workout_sets": "id, workout_exercise_id, set_number, weight, reps, is_completed, completed_at",
        "workout_intervals": "id, workout_exercise_id, client_run_id, work_seconds, rest_seconds, planned_rounds, completed_rounds, elapsed_seconds, weight, completed_at",
    }

    def records(connection):
        return {table: connection.exec_driver_sql(f"SELECT {columns} FROM {table} ORDER BY id").all()
                for table, columns in fields.items()}

    with engine.connect() as db:
        assert db.exec_driver_sql("PRAGMA journal_mode = WAL").scalar_one() == "wal"
        db.exec_driver_sql(
            "INSERT INTO exercises VALUES (99, 'Custom Press', 'custom press', 'Chest', "
            "'Dumbbell', '2025-02-03 05:30:00', '2025-02-03 05:45:00')"
        )
        db.exec_driver_sql(
            "INSERT INTO workout_sessions (id, name, status, started_at, completed_at) VALUES "
            "(37, 'Legacy completed', 'completed', '2025-02-03 05:30:00', '2025-02-03 06:30:00'), "
            "(42, 'Legacy active', 'in_progress', '2025-02-03 07:30:00', NULL)"
        )
        db.exec_driver_sql(
            "INSERT INTO workout_exercises VALUES (56, 37, 99, 1, '2025-02-03 06:30:00'), (57, 42, 99, 1, NULL)"
        )
        db.exec_driver_sql("INSERT INTO workout_sets VALUES (71, 56, 1, 12.5, 6, 1, '2025-02-03 06:25:00')")
        db.exec_driver_sql(
            "INSERT INTO workout_intervals VALUES (82, 56, 'legacy-run', 10, 20, 2, 2, 60, 5.5, '2025-02-03 06:27:00')"
        )
        db.commit()
        before = records(db)
        source = Path(engine.url.database)
        assert Path(str(source) + "-wal").stat().st_size > 0
        backup(source, snapshot)

    restored = session.make_engine(f"sqlite:///{snapshot}")
    with restored.connect() as db:
        assert records(db) == before
        assert db.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
        assert db.exec_driver_sql("PRAGMA foreign_key_check").all() == []
        assert db.exec_driver_sql("SELECT version_num FROM alembic_version").scalar_one() == "0005"
    restored.dispose()

    def fail_after_schema(_connection, _cursor, statement, *_args):
        if statement.startswith("INSERT INTO account_initialization"):
            raise RuntimeError("Injected provisioning failure")

    event.listen(engine, "before_cursor_execute", fail_after_schema)
    try:
        with pytest.raises(RuntimeError, match="Injected provisioning failure"):
            create_owner("wrong@example.test", owner_hash, engine)
    finally:
        event.remove(engine, "before_cursor_execute", fail_after_schema)
    with engine.connect() as db:
        assert records(db) == before
        assert not inspect(db).has_table("users")
        assert db.exec_driver_sql("SELECT version_num FROM alembic_version").scalar_one() == "0005"
        assert db.exec_driver_sql("PRAGMA foreign_keys").scalar_one() == 1

    create_owner("owner@example.test", owner_hash, engine)
    with pytest.raises(ValueError, match="only succeed once"):
        create_owner("wrong@example.test", owner_hash, engine)
    command.current(migration, check_heads=True)
    with engine.begin() as db:
        assert records(db) == before
        assert db.exec_driver_sql("PRAGMA foreign_key_check").all() == []
        assert db.exec_driver_sql("SELECT id, email FROM users").all() == [(1, "owner@example.test")]
        for table in fields.keys() - {"workout_sets"}:
            assert db.exec_driver_sql(f"SELECT DISTINCT owner_id FROM {table}").all() == [(1,)]
        db.exec_driver_sql("INSERT INTO users (id, email, password_hash) VALUES (2, 'other@example.test', 'fixture')")
        db.exec_driver_sql("INSERT INTO exercises (id, name, name_key, muscle_group, owner_id) VALUES (98, 'Other', 'other', 'Back', 2)")
        with pytest.raises(IntegrityError):
            db.exec_driver_sql(
                "INSERT INTO workout_exercises (workout_session_id, exercise_id, owner_id, position) VALUES (42, 98, 1, 2)"
            )

    with Session(engine) as db:
        db.add(LoginSession(digest=digest(OWNER_TOKEN), context=OWNER_CONTEXT, user_id=1, expires_at=int(time()) + 3600))
        db.commit()
    api = api_for(engine)
    detail = api("GET", "/api/workouts/37").json()
    assert detail["exercises"][0]["sets"][0]["id"] == 71
    assert detail["exercises"][0]["intervals"][0]["id"] == 82
    stats = api("GET", "/api/workout-stats/workouts/37?timezone=UTC").json()
    assert (stats["duration_seconds"], stats["rep_count"], stats["set_count"]) == (3600, 6, 1)
    assert api("GET", "/api/workouts?status=in_progress").json()[0]["id"] == 42
