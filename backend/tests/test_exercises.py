import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.exercise import Exercise

PATH = "/api/exercises"


def create(request_api, name="Bench Press", muscle_group="Chest", equipment=None):
    response = request_api("POST", json={"name": name, "muscle_group": muscle_group, "equipment": equipment})
    assert response.status_code == 201, response.text
    return response.json()


def test_create_and_fetch(request_api):
    exercise = create(request_api, "  Bench Press  ", equipment="Barbell")
    assert exercise["name"] == "Bench Press"
    assert exercise["muscle_group"] == "Chest"
    assert exercise["equipment"] == "Barbell"
    assert exercise["created_at"].endswith("Z")
    assert exercise["updated_at"].endswith("Z")
    assert request_api("GET", f"{PATH}/{exercise['id']}").json() == exercise
    assert request_api("GET").json() == [exercise]


def test_update_and_clear_equipment(request_api):
    exercise = create(request_api, equipment="Barbell")
    url = f"{PATH}/{exercise['id']}"
    response = request_api("PATCH", url, json={"name": "  Decline Press  ", "equipment": None})
    assert response.status_code == 200
    updated = response.json()
    assert updated["name"] == "Decline Press"
    assert updated["muscle_group"] == "Chest"
    assert updated["equipment"] is None
    assert updated["created_at"] == exercise["created_at"]
    assert updated["updated_at"] > exercise["updated_at"]
    assert request_api("PATCH", url, json={}).json() == updated
    assert request_api("PATCH", url, json={"muscle_group": "Shoulders"}).json()["muscle_group"] == "Shoulders"


def test_delete(request_api):
    exercise = create(request_api)
    url = f"{PATH}/{exercise['id']}"
    response = request_api("DELETE", url)
    assert response.status_code == 204
    assert response.content == b""
    assert request_api("GET", url).status_code == 404
    assert request_api("GET").json() == []


def test_search_filter_and_sort(request_api):
    press = create(request_api, "Bench Press")
    leg_press = create(request_api, "Leg Press", "Legs")
    fly = create(request_api, "incline Fly", "Chest")
    pull = create(request_api, "Ab Pull 100%", "Core")
    assert [row["id"] for row in request_api("GET").json()] == [pull["id"], press["id"], fly["id"], leg_press["id"]]
    assert request_api("GET", params={"search": "  pReSs ", "muscle_group": "Chest"}).json() == [press]
    assert request_api("GET", params={"muscle_group": "Chest"}).json() == [press, fly]
    assert request_api("GET", params={"search": "%"}).json() == [pull]


def test_duplicate_names(request_api):
    exercise = create(request_api, "Straße Press")
    other = create(request_api, "Incline Press")
    assert request_api("POST", json={"name": " STRASSE PRESS ", "muscle_group": "Chest"}).status_code == 409
    assert request_api("GET", params={"search": "STRASSE"}).json() == [exercise]
    assert request_api("PATCH", f"{PATH}/{other['id']}", json={"name": "straße PRESS"}).status_code == 409
    assert request_api("GET", f"{PATH}/{other['id']}").json() == other
    assert request_api("PATCH", f"{PATH}/{exercise['id']}", json={"name": "STRASSE PRESS"}).status_code == 200


def test_unique_name_key_in_database(engine):
    with Session(engine) as session:
        session.add_all([
            Exercise(name="Bench Press", muscle_group="Chest"),
            Exercise(name="  BENCH PRESS  ", muscle_group="Chest"),
        ])
        with pytest.raises(IntegrityError):
            session.commit()


@pytest.mark.parametrize("payload", [
    {"name": "Press", "muscle_group": "Abs"},
    {"name": "Press", "muscle_group": "Chest", "equipment": "Shoe"},
    {"muscle_group": "Chest"},
    {"name": "Press"},
    {"name": " \t ", "muscle_group": "Chest"},
    {"name": "x" * 121, "muscle_group": "Chest"},
])
def test_invalid_create(request_api, payload):
    assert request_api("POST", json=payload).status_code == 422


@pytest.mark.parametrize("payload", [
    {"name": None},
    {"name": " "},
    {"muscle_group": None},
    {"muscle_group": "Abs"},
    {"equipment": "Shoe"},
])
def test_invalid_update(request_api, payload):
    exercise = create(request_api)
    assert request_api("PATCH", f"{PATH}/{exercise['id']}", json=payload).status_code == 422


@pytest.mark.parametrize("method", ["GET", "PATCH", "DELETE"])
def test_nonexistent_exercise(request_api, method):
    kwargs = {"json": {"name": "Press"}} if method == "PATCH" else {}
    response = request_api(method, f"{PATH}/123", **kwargs)
    assert response.status_code == 404
    assert response.json() == {"detail": "Exercise not found"}


def test_invalid_filter(request_api):
    assert request_api("GET", params={"muscle_group": "Abs"}).status_code == 422


def test_json_write_cors(request_api):
    if not settings.cors_origins:
        pytest.skip("No CORS origins are configured")
    origin = settings.cors_origins[0]
    for method in ["POST", "PATCH", "DELETE"]:
        response = request_api("OPTIONS", headers={
            "Origin": origin,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "Content-Type",
        })
        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == origin
