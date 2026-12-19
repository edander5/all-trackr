from concurrent.futures import ThreadPoolExecutor
from time import time

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.cli import issue_code
from app.core.auth import digest
from app.models.account import AccountCode, Initialization, LoginSession, User
from conftest import OWNER_CONTEXT, OWNER_PASSWORD, OWNER_TOKEN

AUTH = "/api/auth"
FRIEND_EMAIL = "friend@example.test"
FRIEND_PASSWORD = "Friends fixture passphrase"
NEW_PASSWORD = "Another fixture passphrase"


def login(api, email, password):
    return api("POST", f"{AUTH}/login", account=None, json={"email": email, "password": password})


def identity(response):
    assert response.status_code == 200, response.text
    return response.cookies["__Host-tracker-session"], response.json()["context"]


def register(api, engine):
    code = issue_code("invite", FRIEND_EMAIL, engine)
    response = api("POST", f"{AUTH}/register", account=None,
                   json={"email": FRIEND_EMAIL.upper(), "code": code, "password": FRIEND_PASSWORD})
    assert response.status_code == 204, response.text
    return identity(login(api, FRIEND_EMAIL, FRIEND_PASSWORD))


def test_session_cookie_origin_expiration_and_logout(request_api, engine):
    api = request_api
    assert api("GET", "/api/health", account=None).status_code == 200
    for path in ["/api/exercises", "/api/workouts", "/api/workout-stats/overview", f"{AUTH}/session"]:
        response = api("GET", path, account=None)
        assert response.status_code == 401
        assert response.headers["cache-control"] == "no-store"
    data = {"email": "owner@example.test", "password": OWNER_PASSWORD}
    assert api("POST", f"{AUTH}/login", account=None, headers={"Origin": "null"}, json=data).status_code == 403
    assert api("POST", f"{AUTH}/login", account=None, headers={"Origin": "https://tracker.test.evil"}, json=data).status_code == 403
    response = login(api, **data)
    first = identity(response)
    cookie = response.headers["set-cookie"]
    assert all(attribute in cookie.lower() for attribute in ["httponly", "secure", "samesite=lax", "path=/", "max-age=2592000"])
    assert "domain=" not in cookie.lower()
    assert first[0] not in response.text
    assert api("GET", f"{AUTH}/session", account=(first[0], "")).json()["email"] == data["email"]
    assert api("GET", "/api/exercises", account=(first[0], OWNER_CONTEXT)).status_code == 409
    rotated = api("POST", f"{AUTH}/login", account=first, json=data)
    second = identity(rotated)
    assert second != first
    assert api("GET", "/api/exercises", account=first).status_code == 401
    with Session(engine) as db:
        assert db.get(LoginSession, second[0]) is None
        db.execute(update(LoginSession).where(LoginSession.digest == digest(second[0])).values(expires_at=int(time()) - 1))
        db.commit()
    assert api("GET", f"{AUTH}/session", account=second).status_code == 401
    third = identity(login(api, **data))
    logout = api("POST", f"{AUTH}/logout", account=third)
    assert logout.status_code == 204
    assert "Max-Age=0" in logout.headers["set-cookie"]
    assert api("GET", f"{AUTH}/session", account=third).status_code == 401


def test_invitation_is_atomic_email_bound_and_single_use(request_api, engine):
    api = request_api
    code = issue_code("invite", FRIEND_EMAIL, engine)
    body = {"email": FRIEND_EMAIL, "code": code, "password": FRIEND_PASSWORD}
    endpoint = f"{AUTH}/register"
    assert api("POST", endpoint, account=None, json={**body, "email": "other@example.test"}).status_code == 400
    with ThreadPoolExecutor(max_workers=2) as pool:
        first, second = pool.map(lambda _: api("POST", endpoint, account=None, json=body), range(2))
    assert sorted([first.status_code, second.status_code]) == [204, 400]
    with Session(engine) as db:
        assert db.get(AccountCode, digest(code)) is None
        user = db.scalar(select(User).where(User.email == FRIEND_EMAIL))
        assert user.password_hash.startswith("$argon2id$")
        assert db.get(Initialization, 1).owner_id == 1
    friend = identity(login(api, FRIEND_EMAIL, FRIEND_PASSWORD))
    assert len(api("GET", "/api/exercises", account=friend).json()) == 13
    assert api("GET", "/api/exercises").json() == []
    assert api("GET", f"{AUTH}/timer-import", account=friend).status_code == 404


def test_password_change_and_reset_revoke_all_sessions(request_api, engine):
    api = request_api
    friend = register(api, engine)
    other = identity(login(api, FRIEND_EMAIL, FRIEND_PASSWORD))
    request = {"current_password": "Wrong password", "password": NEW_PASSWORD}
    path = f"{AUTH}/password/change"
    assert api("POST", path, account=friend, json=request).status_code == 400
    assert api("POST", path, account=friend, json={**request, "current_password": FRIEND_PASSWORD}).status_code == 204
    for session in [friend, other]:
        assert api("GET", f"{AUTH}/session", account=session).status_code == 401
    assert login(api, FRIEND_EMAIL, FRIEND_PASSWORD).status_code == 401
    changed = identity(login(api, FRIEND_EMAIL, NEW_PASSWORD))
    expired = issue_code("reset", FRIEND_EMAIL, engine)
    with Session(engine) as db:
        db.execute(update(AccountCode).values(expires_at=0))
        db.commit()
    body = {"email": FRIEND_EMAIL, "code": expired, "password": FRIEND_PASSWORD}
    reset = f"{AUTH}/password/reset"
    assert api("POST", reset, account=None, json=body).status_code == 400
    body["code"] = issue_code("reset", FRIEND_EMAIL, engine)
    response = api("POST", reset, account=None, json=body)
    assert response.status_code == 204
    assert "set-cookie" not in response.headers
    assert api("POST", reset, account=None, json=body).status_code == 400
    assert api("GET", f"{AUTH}/session", account=changed).status_code == 401
    assert identity(login(api, FRIEND_EMAIL, FRIEND_PASSWORD))


def test_closed_initialization_and_rate_limit(request_api, engine):
    api = request_api
    for _ in range(8):
        assert login(api, "missing@example.test", "wrong").status_code == 401
    assert login(api, "missing@example.test", "wrong").status_code == 429
    with Session(engine) as db:
        db.execute(delete(Initialization))
        db.commit()
    assert login(api, "owner@example.test", OWNER_PASSWORD).status_code == 503
    assert api("GET", "/api/exercises", account=(OWNER_TOKEN, OWNER_CONTEXT)).status_code == 503


def test_cross_account_workouts_library_stats_and_interval_retries(request_api, engine):
    api = request_api
    friend = register(api, engine)
    common_name = {"name": "Private Cable Pull", "muscle_group": "Back"}
    owner_exercise = api("POST", "/api/exercises", json=common_name).json()["id"]
    friend_exercise = api("POST", "/api/exercises", account=friend, json=common_name).json()["id"]
    owner_workout = api("POST", "/api/workouts", json={"name": "Owner workout"}).json()["id"]
    owner_path = f"/api/workouts/{owner_workout}"
    owner_entry = api("POST", f"{owner_path}/exercises", json={"exercise_id": owner_exercise}).json()["id"]
    owner_entry_path = f"{owner_path}/exercises/{owner_entry}"
    owner_set = api("POST", f"{owner_entry_path}/sets", json={"weight": 10, "reps": 5, "is_completed": True}).json()["id"]
    interval = dict(client_run_id="same-run", work_seconds=10, rest_seconds=20, planned_rounds=1,
                    completed_rounds=1, elapsed_seconds=30)
    saved = api("POST", f"{owner_entry_path}/intervals", json=interval)
    assert saved.status_code == 201, saved.text
    assert api("GET", f"{AUTH}/timer-import").json()["entry_ids"] == [owner_entry]

    friend_workout = api("POST", "/api/workouts", account=friend, json={"name": "Friend workout"})
    assert friend_workout.status_code == 201
    friend_path = f"/api/workouts/{friend_workout.json()['id']}"
    assert api("POST", f"{friend_path}/exercises", account=friend, json={"exercise_id": owner_exercise}).status_code == 404
    friend_entry = api("POST", f"{friend_path}/exercises", account=friend, json={"exercise_id": friend_exercise}).json()["id"]
    friend_entry_path = f"{friend_path}/exercises/{friend_entry}"
    assert api("POST", f"{friend_entry_path}/intervals", account=friend, json=interval).status_code == 201
    assert api("POST", f"{friend_entry_path}/intervals", account=friend, json=interval).status_code == 201
    assert api("PATCH", f"{friend_entry_path}/sets/{owner_set}", account=friend, json={"reps": 6}).status_code == 404
    assert api("DELETE", f"{friend_entry_path}/intervals/{saved.json()['id']}", account=friend).status_code == 404
    assert api("POST", f"{friend_path}/exercises/{owner_entry}/sets", account=friend).status_code == 404

    for method, path, body in [
        ("GET", owner_path, None), ("DELETE", owner_path, None), ("PATCH", owner_path, {"name": "Denied"}),
        ("POST", f"{owner_path}/finish", None), ("POST", f"{owner_entry_path}/sets", None),
        ("PATCH", f"{owner_entry_path}/sets/{owner_set}", {"reps": 6}),
        ("DELETE", f"{owner_entry_path}/intervals/{saved.json()['id']}", None),
        ("GET", f"/api/exercises/{owner_exercise}", None),
        ("PATCH", f"/api/exercises/{owner_exercise}", {"name": "Denied"}),
        ("DELETE", f"/api/exercises/{owner_exercise}", None),
        ("GET", f"/api/workout-stats/exercises/{owner_exercise}", None),
    ]:
        assert api(method, path, account=friend, **({"json": body} if body is not None else {})).status_code == 404
    assert api("POST", f"{owner_path}/finish").status_code == 200
    assert api("GET", f"/api/workout-stats/workouts/{owner_workout}", account=friend).status_code == 404
    assert api("GET", "/api/workout-stats/overview", account=friend).json()["workout_count"] == 0
    assert api("GET", "/api/workout-stats/overview").json()["workout_count"] == 1
    assert [row["name"] for row in api("GET", "/api/workouts", account=friend).json()] == ["Friend workout"]
    assert api("GET", friend_path).status_code == 404
