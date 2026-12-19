from secrets import token_hex
from time import time
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, StringConstraints, field_validator
from sqlalchemy import delete, select, update

from app.core.auth import (
    SESSION_AGE, TOKEN, CurrentUser, Database, Identity, digest, dummy_hash, hash_password, hasher,
    initialized, new_token, normalize_email, read_identity, require_origin, throttle, verify_password,
)
from app.core.config import settings
from app.core.starter_exercises import DEFAULT_EXERCISES
from app.models.account import AccountCode, LoginSession, User
from app.models.exercise import Exercise
from app.models.workout import WorkoutExercise, WorkoutSession

router = APIRouter(prefix="/auth", tags=["Account"], dependencies=[Depends(initialized), Depends(require_origin)])
Password = Annotated[str, StringConstraints(min_length=15, max_length=128)]
CurrentPassword = Annotated[str, StringConstraints(max_length=128)]


class EmailInput(BaseModel):
    email: Annotated[str, StringConstraints(max_length=254)]

    _normalize = field_validator("email")(normalize_email)


class Login(EmailInput):
    password: CurrentPassword


class Redeem(EmailInput):
    code: Annotated[str, StringConstraints(strip_whitespace=True, min_length=43, max_length=43, pattern=TOKEN.pattern)]
    password: Password


class ChangePassword(BaseModel):
    current_password: CurrentPassword
    password: Password


class SessionInfo(BaseModel):
    user_id: int
    email: str
    is_owner: bool
    context: str
    expires_at: int
    server_time: int


def session_info(identity: Identity) -> SessionInfo:
    return SessionInfo(
        user_id=identity.user_id, email=identity.email, is_owner=identity.is_owner,
        context=identity.context, expires_at=identity.expires_at, server_time=int(time()),
    )


def clear_session(response: Response) -> None:
    response.delete_cookie(
        settings.session_cookie, path="/", secure=not settings.allow_http_dev, httponly=True, samesite="lax",
    )


@router.get("/session", response_model=SessionInfo)
def session_state(identity: Annotated[Identity, Depends(read_identity)]):
    return session_info(identity)


@router.post("/login", response_model=SessionInfo)
def login(payload: Login, request: Request, response: Response, db: Database):
    throttle("login", payload.email)
    account = db.execute(select(User.id, User.password_hash).where(User.email == payload.email)).one_or_none()
    db.rollback()
    failure = HTTPException(401, "Email or password is incorrect.")
    if not verify_password(payload.password, account.password_hash if account else dummy_hash) or not account:
        raise failure
    updated = hash_password(payload.password) if hasher.check_needs_rehash(account.password_hash) else None

    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    user = db.get(User, account.id)
    if user is None or user.password_hash != account.password_hash:
        raise failure
    if updated:
        user.password_hash = updated
    now = int(time())
    db.execute(delete(LoginSession).where(LoginSession.expires_at <= now))
    old_token = request.cookies.get(settings.session_cookie, "")
    if TOKEN.fullmatch(old_token):
        db.execute(delete(LoginSession).where(LoginSession.digest == digest(old_token)))
    token = new_token()
    session = LoginSession(digest=digest(token), context=token_hex(16), user_id=user.id, expires_at=now + SESSION_AGE)
    db.add(session)
    result = SessionInfo(
        user_id=user.id, email=user.email, is_owner=user.id == initialized(db).owner_id,
        context=session.context, expires_at=session.expires_at, server_time=now,
    )
    db.commit()
    response.set_cookie(
        settings.session_cookie, token, max_age=SESSION_AGE, path="/", httponly=True,
        secure=not settings.allow_http_dev, samesite="lax",
    )
    return result


@router.post("/logout", status_code=204)
def logout(response: Response, identity: CurrentUser, db: Database):
    db.execute(delete(LoginSession).where(LoginSession.digest == identity.digest))
    db.commit()
    clear_session(response)


def redeem_code(payload: Redeem, db: Database, kind: str) -> AccountCode:
    throttle(kind, payload.email)
    code = db.get(AccountCode, digest(payload.code))
    if code is None or code.kind != kind or code.email != payload.email or code.expires_at <= int(time()):
        raise HTTPException(400, "The code is invalid or expired.")
    return code


def consume_code(db: Database, key: str) -> None:
    changed = db.execute(delete(AccountCode).where(AccountCode.digest == key, AccountCode.expires_at > int(time())))
    if not changed.rowcount:
        raise HTTPException(400, "The code is invalid or expired.")


@router.post("/register", status_code=204)
def register(payload: Redeem, db: Database):
    code = redeem_code(payload, db, "invite")
    key = code.digest
    db.rollback()
    encoded = hash_password(payload.password)
    consume_code(db, key)
    if db.scalar(select(User.id).where(User.email == payload.email)) is not None:
        raise HTTPException(400, "The code is invalid or expired.")
    user = User(email=payload.email, password_hash=encoded)
    db.add(user)
    db.flush()
    db.add_all([
        Exercise(owner_id=user.id, name=name, muscle_group=muscle, equipment=equipment)
        for name, muscle, equipment in DEFAULT_EXERCISES
    ])
    db.commit()


@router.post("/password/reset", status_code=204)
def reset_password(payload: Redeem, db: Database):
    code = redeem_code(payload, db, "reset")
    key, user_id = code.digest, code.user_id
    db.rollback()
    encoded = hash_password(payload.password)
    consume_code(db, key)
    db.execute(update(User).where(User.id == user_id).values(password_hash=encoded))
    db.execute(delete(LoginSession).where(LoginSession.user_id == user_id))
    db.commit()


@router.post("/password/change", status_code=204)
def change_password(payload: ChangePassword, response: Response, identity: CurrentUser, db: Database):
    throttle("change", identity.email)
    observed = db.scalar(select(User.password_hash).where(User.id == identity.user_id))
    db.rollback()
    if not observed or not verify_password(payload.current_password, observed):
        raise HTTPException(400, "Current password is incorrect.")
    encoded = hash_password(payload.password)
    live_session = select(LoginSession.digest).where(
        LoginSession.digest == identity.digest, LoginSession.expires_at > int(time()),
    ).exists()
    changed = db.execute(update(User).where(
        User.id == identity.user_id, User.password_hash == observed, live_session,
    ).values(password_hash=encoded))
    if not changed.rowcount:
        raise HTTPException(401, "Sign in again to continue.")
    db.execute(delete(LoginSession).where(LoginSession.user_id == identity.user_id))
    db.execute(delete(AccountCode).where(AccountCode.user_id == identity.user_id))
    db.commit()
    clear_session(response)


class TimerImport(BaseModel):
    exercise_ids: list[int]
    workout_id: int | None
    entry_ids: list[int]


@router.get("/timer-import", response_model=TimerImport)
def timer_import(user: CurrentUser, db: Database):
    if not user.is_owner:
        raise HTTPException(404, "Page not found.")
    workout_id = db.scalar(select(WorkoutSession.id).where(
        WorkoutSession.owner_id == user.user_id, WorkoutSession.status == "in_progress",
    ))
    exercise_ids = list(db.scalars(select(Exercise.id).where(Exercise.owner_id == user.user_id)))
    entry_ids = list(db.scalars(select(WorkoutExercise.id).where(
        WorkoutExercise.workout_session_id == workout_id, WorkoutExercise.owner_id == user.user_id,
        WorkoutExercise.finished_at.is_(None),
    ))) if workout_id is not None else []
    return TimerImport(exercise_ids=exercise_ids, workout_id=workout_id, entry_ids=entry_ids)
