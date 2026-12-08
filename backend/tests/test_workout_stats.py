from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.models.exercise import Exercise
from app.models.workout import WorkoutExercise, WorkoutSession, WorkoutSet

PATH = "/api/workout-stats"
ZONE = "America/Phoenix"


@pytest.fixture
def history(engine):
    with Session(engine) as db:
        bench = Exercise(name="Bench", muscle_group="Chest", equipment="Barbell")
        pull = Exercise(name="Pull-Ups", muscle_group="Back", equipment="Bodyweight")
        db.add_all([bench, pull])
        db.flush()
        ids = []
        for day, weight, reps in [(3, 100, 5), (10, 110, 6), (17, 110, 6)]:
            completed = datetime(2025, 2, day, 6, 30, tzinfo=timezone.utc)
            workout = WorkoutSession(name="Strength", status="completed",
                                     started_at=completed - timedelta(hours=1), completed_at=completed)
            db.add(workout)
            db.flush()
            ids.append(workout.id)
            for position, (exercise, load, count) in enumerate([(bench, weight, 5), (pull, 0, reps)], 1):
                entry = WorkoutExercise(workout_session_id=workout.id, exercise_id=exercise.id, position=position)
                db.add(entry)
                db.flush()
                db.add(WorkoutSet(workout_exercise_id=entry.id, set_number=1, weight=Decimal(load),
                                  reps=count, is_completed=True, completed_at=completed))
                db.add(WorkoutSet(workout_exercise_id=entry.id, set_number=2, weight=999,
                                  reps=30, is_completed=False))
        db.add(WorkoutSession(name="Active"))
        result = (*ids, bench.id, pull.id)
        db.commit()
        return result


def read(api, path, **params):
    response = api("GET", f"{PATH}/{path}", params={"timezone": ZONE, **params})
    assert response.status_code == 200, response.text
    return response.json()


def test_filtered_overview_and_workout_agree(request_api, history):
    _, second, _, _, _ = history
    filters = dict(range="custom", start_date="2025-02-09", end_date="2025-02-09")
    overview = read(request_api, "overview", **filters)
    detail = read(request_api, f"workouts/{second}")
    records = read(request_api, "records", view="history", **filters)
    assert overview["workout_count"] == 1
    assert overview["workouts_per_week"] == 7
    assert overview["avg_duration_seconds"] == detail["duration_seconds"] == 3600
    assert overview["avg_exercises_per_workout"] == overview["avg_sets_per_workout"] == 2
    assert overview["avg_sets_per_exercise"] == 1
    assert overview["avg_reps_per_set"] == detail["avg_reps"] == 5.5
    assert overview["avg_reps_per_workout"] == detail["rep_count"] == 11
    assert overview["pr_count"] == len(detail["records"]) == len(records["items"]) == 6
    assert all(not item["baseline"] for item in records["items"])
    assert detail["muscle_groups"] == ["Back", "Chest"]


def test_exercise_progress_records_and_delete(request_api, history):
    _, second, third, bench, pull = history
    weighted = read(request_api, f"exercises/{bench}", range="all")
    assert weighted["summary"]["avg_weight"] == pytest.approx(320 / 3)
    assert weighted["summary"]["estimated_1rm"] == pytest.approx(110 * (1 + 5 / 30))
    assert weighted["change"]["max_weight"] == 10
    assert weighted["previous"]["workout_id"] == second
    bodyweight = read(request_api, f"exercises/{pull}", range="all")
    assert bodyweight["change"]["max_reps"] == 1
    assert bodyweight["summary"]["estimated_1rm"] is None
    assert bodyweight["summary"]["avg_volume_per_workout"] == 0
    best = read(request_api, "records", range="all", exercise_id=pull)
    assert {item["record_type"] for item in best["items"]} == {"max_reps", "total_reps"}
    assert {item["workout_id"] for item in best["items"]} == {second}
    assert read(request_api, f"workouts/{third}")["records"] == []
    assert request_api("DELETE", f"/api/workouts/{second}").status_code == 204
    assert len(read(request_api, f"workouts/{third}")["records"]) == 6


def test_activity_and_empty_ranges(request_api, history):
    activity = read(request_api, "activity", range="custom", start_date="2025-02-02", end_date="2025-02-20")
    assert activity["active_days"] == {"2025-02-02": 1, "2025-02-09": 1, "2025-02-16": 1}
    assert [row["workout_count"] for row in activity["weeks"]] == [1, 1, 1, 0]
    assert activity["months"][0]["workout_count"] == 3
    assert activity["current_streak"] == activity["longest_streak"] == 3
    assert {row["days_since"] for row in activity["muscle_groups"]} == {4}
    empty = read(request_api, "overview", range="custom", start_date="2025-01-01", end_date="2025-01-02")
    assert empty["workout_count"] == 0
    assert empty["avg_reps_per_set"] is None
    assert request_api("GET", f"{PATH}/overview?timezone=missing").status_code == 422
    assert request_api("GET", f"{PATH}/overview?range=custom").status_code == 422
    assert request_api("GET", f"{PATH}/exercises/999").status_code == 404
