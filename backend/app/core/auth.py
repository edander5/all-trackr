import hashlib
import re
import secrets
from collections import deque
from threading import BoundedSemaphore, Lock
from time import monotonic, time
from typing import Annotated, NamedTuple

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_session
from app.models.account import Initialization, LoginSession, User

Database = Annotated[Session, Depends(get_session)]
SESSION_AGE = 30 * 24 * 60 * 60
EMAIL = re.compile(r"[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+")
TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")
hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)
argon_slots = BoundedSemaphore(2)
attempt_lock = Lock()
attempts: deque[tuple[float, str, str]] = deque()


def normalize_email(email: str) -> str:
    email = email.strip().casefold()
    if len(email) > 254 or not EMAIL.fullmatch(email):
        raise ValueError("Enter a valid email address.")
    return email


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_password(password: str) -> str:
    if not 15 <= len(password) <= 128:
        raise ValueError("Use a password between 15 and 128 characters.")
    with argon_slots:
        return hasher.hash(password)


dummy_hash = hash_password(new_token())


def verify_password(password: str, encoded: str) -> bool:
    with argon_slots:
        try:
            return hasher.verify(encoded, password)
        except VerifyMismatchError:
            return False


def throttle(action: str, subject: str) -> None:
    now = monotonic()
    with attempt_lock:
        while attempts and attempts[0][0] <= now - 900:
            attempts.popleft()
        if len(attempts) >= 60 or sum(
            kind == action and key == subject for _, kind, key in attempts
        ) >= 8:
            raise HTTPException(429, "Too many attempts. Try again in 15 minutes.", headers={"Retry-After": "900"})
        attempts.append((now, action, subject))


def require_origin(request: Request) -> None:
    if request.method not in {"GET", "HEAD", "OPTIONS"} and request.headers.get("origin") != settings.app_origin:
        raise HTTPException(403, "Request origin is not allowed.")


def initialized(db: Database) -> Initialization:
    marker = db.get(Initialization, 1)
    if marker is None:
        raise HTTPException(503, "Account setup is incomplete.")
    return marker


class Identity(NamedTuple):
    user_id: int
    email: str
    is_owner: bool
    context: str
    digest: str
    expires_at: int


def read_identity(request: Request, db: Database, marker: Annotated[Initialization, Depends(initialized)]) -> Identity:
    token = request.cookies.get(settings.session_cookie)
    if token and TOKEN.fullmatch(token):
        row = db.execute(
            select(User.id, User.email, LoginSession.context, LoginSession.digest, LoginSession.expires_at)
            .join(LoginSession, LoginSession.user_id == User.id)
            .where(LoginSession.digest == digest(token), LoginSession.expires_at > int(time()))
        ).one_or_none()
        if row:
            return Identity(row.id, row.email, row.id == marker.owner_id, row.context, row.digest, row.expires_at)
    raise HTTPException(401, "Sign in to continue.")


def require_identity(request: Request, identity: Annotated[Identity, Depends(read_identity)]) -> Identity:
    if request.headers.get("x-tracker-session") != identity.context:
        raise HTTPException(409, "Your browser session changed. Sign in again.", headers={"X-Tracker-Session-Changed": "1"})
    return identity


CurrentUser = Annotated[Identity, Depends(require_identity)]
