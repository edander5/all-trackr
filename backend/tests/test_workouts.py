from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app.models.workout import WorkoutExercise, WorkoutSet

PATH = "/api/workouts"


def created(response):
    assert response.status_code == 201, response.text
    return response.json()


def start(api, name="Push Day"):
    return f"{PATH}/{created(api('POST', PATH, json={'name': name}))['id']}"


def add_exercise(api, workout, name="Bench Press"):
    library = created(api("POST", "/api/exercises", json={"name": name, "muscle_group": "Chest"}))
    entry = created(api("POST", f"{workout}/exercises", json={"exercise_id": library["id"]}))
    return library, f"{workout}/exercises/{entry['id']}"


def add_set(api, exercise, **values):
    return created(api("POST", f"{exercise}/sets", json=values))


def complete(api, exercise, set_row):
    return api("PATCH", f"{exercise}/sets/{set_row['id']}", json={"is_completed": True})


def test_create_get_rename_and_filter(request_api):
    api = request_api
    workout = start(api, "  Push Day  ")
    detail = api("GET", workout).json()
    assert (detail["name"], detail["status"], detail["exercises"]) == ("Push Day", "in_progress", [])
    assert detail["started_at"].endswith("Z")
    assert detail["created_at"].endswith("Z")
    assert detail["updated_at"].endswith("Z")
    assert detail["completed_at"] is None
    assert api("PATCH", workout, json={"name": "  Upper Body "}).json()["name"] == "Upper Body"
    active = api("GET", PATH, params={"status": "in_progress"}).json()
    assert [(row["name"], row["exercise_count"], row["completed_set_count"]) for row in active] == [("Upper Body", 0, 0)]
    assert api("GET", PATH, params={"status": "completed"}).json() == []
    assert api("GET", PATH, params={"status": "other"}).status_code == 422
    assert api("GET", f"{PATH}/999").status_code == 404
    assert api("PATCH", f"{PATH}/999", json={"name": "Missing"}).status_code == 404


@pytest.mark.parametrize("name", [" \t ", "a" * 121, None])
def test_invalid_name(request_api, name):
    assert request_api("POST", PATH, json={"name": name}).status_code == 422


def test_concurrent_start_allows_one_active_workout(request_api):
    barrier = Barrier(2)

    def create(name):
        barrier.wait(timeout=5)
        return request_api("POST", PATH, json={"name": name}).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(create, ["First", "Second"])) == [201, 409]
    assert len(request_api("GET", PATH).json()) == 1


def test_exercise_order_duplicate_missing_and_removal(request_api, engine):
    api = request_api
    workout = start(api)
    first, exercise = add_exercise(api, workout)
    second, _ = add_exercise(api, workout, "Push-up")
    assert api("POST", f"{workout}/exercises", json={"exercise_id": first["id"]}).status_code == 409
    assert api("POST", f"{workout}/exercises", json={"exercise_id": 999}).status_code == 404
    assert [entry["exercise_id"] for entry in api("GET", workout).json()["exercises"]] == [first["id"], second["id"]]
    add_set(api, exercise, weight="10.25", reps=4)
    assert api("DELETE", exercise).status_code == 204
    assert [entry["exercise_id"] for entry in api("GET", workout).json()["exercises"]] == [second["id"]]
    with engine.connect() as connection:
        assert connection.scalar(select(func.count()).select_from(WorkoutSet)) == 0
    assert api("DELETE", f"/api/exercises/{first['id']}").status_code == 204


def test_set_edit_completion_and_sequential_numbering(request_api):
    api = request_api
    workout = start(api)
    _, exercise = add_exercise(api, workout)
    first = created(api("POST", f"{exercise}/sets"))
    assert (first["weight"], first["reps"], first["is_completed"], first["completed_at"]) == (None, None, False, None)
    assert complete(api, exercise, first).status_code == 409
    url = f"{exercise}/sets/{first['id']}"
    response = api("PATCH", url, json={"weight": "22.5", "reps": 10})
    assert (response.json()["weight"], response.json()["reps"]) == ("22.50", 10)
    done = complete(api, exercise, first).json()
    assert done["is_completed"] and done["completed_at"].endswith("Z")
    assert complete(api, exercise, first).json()["completed_at"] == done["completed_at"]
    assert api("PATCH", url, json={"reps": None}).status_code == 409
    reopened = api("PATCH", url, json={"is_completed": False, "weight": "0"}).json()
    assert not reopened["is_completed"] and reopened["completed_at"] is None
    assert complete(api, exercise, first).status_code == 200
    middle = add_set(api, exercise)
    final = add_set(api, exercise)
    assert api("DELETE", f"{exercise}/sets/{middle['id']}").status_code == 204
    rows = api("GET", workout).json()["exercises"][0]["sets"]
    assert [(row["id"], row["set_number"]) for row in rows] == [(first["id"], 1), (final["id"], 2)]
    assert add_set(api, exercise)["set_number"] == 3


@pytest.mark.parametrize("payload", [{"weight": -1}, {"weight": "1.001"}, {"reps": 0}, {"reps": 1.5}])
def test_invalid_set_values(request_api, payload):
    workout = start(request_api)
    _, exercise = add_exercise(request_api, workout)
    assert request_api("POST", f"{exercise}/sets", json=payload).status_code == 422


def test_finish_history_and_read_only_rules(request_api):
    api = request_api
    workout = start(api)
    _, exercise = add_exercise(api, workout)
    first = add_set(api, exercise, weight=135, reps=10)
    second = add_set(api, exercise)
    assert api("POST", f"{workout}/finish").status_code == 409
    assert complete(api, exercise, first).status_code == 200
    finished = api("POST", f"{workout}/finish").json()
    assert finished["status"] == "completed"
    assert finished["completed_at"].endswith("Z")
    assert finished["completed_at"] >= finished["started_at"]
    history = api("GET", PATH, params={"status": "completed"}).json()
    assert [(row["id"], row["exercise_count"], row["completed_set_count"]) for row in history] == [(finished["id"], 1, 1)]
    assert api("GET", PATH, params={"status": "in_progress"}).json() == []
    sets = api("GET", workout).json()["exercises"][0]["sets"]
    assert [(row["id"], row["is_completed"]) for row in sets] == [(first["id"], True), (second["id"], False)]
    for method, path, body in [
        ("POST", f"{workout}/finish", None),
        ("PATCH", workout, {"name": "Edited"}),
        ("POST", f"{workout}/exercises", {"exercise_id": 1}),
        ("DELETE", exercise, None),
        ("POST", f"{exercise}/sets", {}),
        ("PATCH", f"{exercise}/sets/{first['id']}", {"weight": 5}),
        ("DELETE", f"{exercise}/sets/{first['id']}", None),
    ]:
        assert api(method, path, **({"json": body} if body is not None else {})).status_code == 409
    new = start(api, "Second Workout")
    assert [row["id"] for row in api("GET", PATH).json()] == [int(new.rsplit("/", 1)[-1]), finished["id"]]


def test_library_reference_protection(request_api, engine):
    api = request_api
    workout = start(api)
    library, exercise = add_exercise(api, workout)
    url = f"/api/exercises/{library['id']}"
    assert api("DELETE", url).status_code == 409
    set_row = add_set(api, exercise, weight=0, reps=5)
    assert complete(api, exercise, set_row).status_code == 200
    assert api("POST", f"{workout}/finish").status_code == 200
    conflict = api("DELETE", url)
    assert conflict.status_code == 409
    assert "workout history" in conflict.json()["detail"]
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(text("DELETE FROM exercises WHERE id = :id"), {"id": library["id"]})
    assert api("GET", url).status_code == 200
    assert api("GET", workout).json()["exercises"][0]["sets"][0]["id"] == set_row["id"]


def test_nested_resource_ownership(request_api, engine):
    api = request_api
    old = start(api)
    _, old_entry = add_exercise(api, old)
    old_set = add_set(api, old_entry, weight=10, reps=10)
    assert complete(api, old_entry, old_set).status_code == 200
    assert api("POST", f"{old}/finish").status_code == 200
    current = start(api)
    _, current_entry = add_exercise(api, current, "Curl")
    wrong_exercise = f"{current}/exercises/{old_entry.rsplit('/', 1)[-1]}"
    assert api("POST", f"{wrong_exercise}/sets", json={}).status_code == 404
    assert api("DELETE", wrong_exercise).status_code == 404
    wrong_set = f"{current_entry}/sets/{old_set['id']}"
    assert api("PATCH", wrong_set, json={"reps": 5}).status_code == 404
    assert api("DELETE", wrong_set).status_code == 404
    with engine.connect() as connection:
        assert connection.scalar(select(func.count()).select_from(WorkoutExercise)) == 2


def test_record_completed_sets_atomically(request_api):
    api = request_api
    workout = start(api)
    _, exercise = add_exercise(api, workout)
    first = add_set(api, exercise, weight="22.5", reps=10, is_completed=True)
    second = add_set(api, exercise, weight="15", reps=8, is_completed=True)
    third = add_set(api, exercise, weight=0, reps=6, is_completed=True)
    assert [(row["set_number"], row["weight"], row["reps"]) for row in [first, second, third]] == [
        (1, "22.50", 10), (2, "15.00", 8), (3, "0.00", 6),
    ]
    assert all(row["is_completed"] and row["completed_at"].endswith("Z") for row in [first, second, third])
    assert api("GET", workout).json()["exercises"][0]["sets"] == [first, second, third]
    assert api("POST", f"{workout}/finish").status_code == 200
    assert api("GET", workout).json()["exercises"][0]["sets"] == [first, second, third]


@pytest.mark.parametrize("values", [
    {}, {"weight": "22.5"}, {"reps": 8}, {"weight": None, "reps": 8},
    {"weight": -1, "reps": 8}, {"weight": "22.555", "reps": 8}, {"weight": 0, "reps": 0},
])
def test_invalid_completed_set_does_not_create_row(request_api, values):
    api = request_api
    workout = start(api)
    _, exercise = add_exercise(api, workout)
    assert api("POST", f"{exercise}/sets", json={**values, "is_completed": True}).status_code == 422
    assert api("GET", workout).json()["exercises"][0]["sets"] == []
    assert add_set(api, exercise, weight=0, reps=1, is_completed=True)["set_number"] == 1


def test_finish_and_reopen_workout_exercise(request_api):
    api = request_api
    workout = start(api)
    _, first = add_exercise(api, workout)
    _, second = add_exercise(api, workout, "Push-up")
    assert api("PATCH", first, json={"is_finished": True}).status_code == 409
    assert api("PATCH", first, json={"is_finished": "true"}).status_code == 422
    pending = add_set(api, first, weight=0, reps=8)
    assert api("PATCH", first, json={"is_finished": True}).status_code == 409
    assert complete(api, first, pending).status_code == 200
    before = api("GET", workout).json()["exercises"][0]
    finished = api("PATCH", first, json={"is_finished": True}).json()
    assert finished["is_finished"] is True
    assert finished["finished_at"].endswith("Z")
    assert finished["sets"] == before["sets"]
    assert api("PATCH", first, json={"is_finished": True}).json() == finished
    detail = api("GET", workout).json()
    assert detail["status"] == "in_progress"
    assert detail["exercises"][0] == finished
    assert detail["exercises"][1]["is_finished"] is False
    assert api("PATCH", f"{workout}/exercises/999", json={"is_finished": True}).status_code == 404
    for method, path, payload in [
        ("POST", f"{first}/sets", {"weight": 0, "reps": 8, "is_completed": True}),
        ("PATCH", f"{first}/sets/{pending['id']}", {"reps": 7}),
        ("DELETE", f"{first}/sets/{pending['id']}", None),
        ("DELETE", first, None),
    ]:
        assert api(method, path, **({"json": payload} if payload is not None else {})).status_code == 409

    reopened = api("PATCH", first, json={"is_finished": False}).json()
    assert reopened["is_finished"] is False and reopened["finished_at"] is None
    assert reopened["sets"] == before["sets"]
    assert api("PATCH", first, json={"is_finished": False}).json() == reopened
    assert api("PATCH", f"{first}/sets/{pending['id']}", json={"reps": 9}).status_code == 200
    add_set(api, second, weight=0, reps=6, is_completed=True)
    later_first = api("PATCH", first, json={"is_finished": True}).json()
    later_second = api("PATCH", second, json={"is_finished": True}).json()
    assert later_first["finished_at"] < later_second["finished_at"]
    assert api("POST", f"{workout}/finish").status_code == 200
    assert api("PATCH", first, json={"is_finished": False}).status_code == 409
    assert api("PATCH", second, json={"is_finished": True}).status_code == 409
    assert api("GET", workout).json()["exercises"] == [later_first, later_second]


def test_delete_completed_workout(request_api, engine):
    api = request_api
    workout = start(api)
    library, exercise = add_exercise(api, workout)
    set_row = add_set(api, exercise, weight=0, reps=5)
    assert complete(api, exercise, set_row).status_code == 200
    assert api("POST", f"{workout}/finish").status_code == 200
    active = start(api, "Another workout")
    shared = created(api("POST", f"{active}/exercises", json={"exercise_id": library["id"]}))

    assert api("DELETE", active).status_code == 409
    assert api("DELETE", workout).status_code == 204
    assert api("DELETE", workout).status_code == 404
    assert api("GET", workout).status_code == 404
    assert api("GET", PATH, params={"status": "completed"}).json() == []
    assert api("GET", active).json()["exercises"][0]["id"] == shared["id"]
    assert api("GET", f"/api/exercises/{library['id']}").status_code == 200
    with engine.connect() as connection:
        assert connection.scalar(select(func.count()).select_from(WorkoutExercise)) == 1
        assert connection.scalar(select(func.count()).select_from(WorkoutSet)) == 0


def test_interval_workout(request_api):
    api = request_api
    workout = start(api)
    _, entry = add_exercise(api, workout)
    path = entry + "/intervals"
    data = dict(client_run_id="test", work_seconds=10, rest_seconds=20, planned_rounds=10,
                completed_rounds=10, elapsed_seconds=300)
    assert api("POST", path, json={**data, "elapsed_seconds": 260}).status_code == 422
    row = created(api("POST", path, json=data))
    assert created(api("POST", path + "?finish=true", json=data)) == row
    exercise = api("GET", workout).json()["exercises"][0]
    assert exercise["is_finished"] and exercise["intervals"] == [row]
    assert api("POST", workout + "/finish").status_code == 200
    assert api("DELETE", path + "/" + str(row["id"])).status_code == 409
    stats = api("GET", workout.replace("/api/", "/api/workout-stats/")).json()
    assert stats["exercise_count"] == 1 and stats["muscle_groups"] == ["Chest"]
    assert stats["rep_count"] == 0 and stats["records"] == []


def test_mixed_interval_workout(request_api):
    api = request_api
    workout = start(api)
    _, entry = add_exercise(api, workout)
    add_set(api, entry, weight=50, reps=8, is_completed=True)
    path = entry + "/intervals"
    data = dict(client_run_id="partial", work_seconds=10, rest_seconds=20, planned_rounds=10,
                completed_rounds=2, elapsed_seconds=65, weight=100)
    row = created(api("POST", path, json=data))
    assert api("DELETE", path + "/" + str(row["id"])).status_code == 204
    created(api("POST", path, json=data))
    assert api("POST", workout + "/finish").status_code == 200
    stats = api("GET", workout.replace("/api/", "/api/workout-stats/")).json()
    assert stats["exercise_count"] == stats["set_count"] == 1
    assert stats["rep_count"] == 8 and stats["exercises"][0]["volume"] == 400
