from pathlib import Path
from urllib.parse import urlsplit

from pydantic import model_validator

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR.parent / ".env",
        env_file_encoding="utf-8",
        env_prefix="TRACKER_",
        env_ignore_empty=True,
        extra="ignore",
    )

    database_url: str = f"sqlite:///{BACKEND_DIR / 'data' / 'tracker.sqlite3'}"
    app_origin: str = "http://localhost:5173"
    allow_http_dev: bool = False

    @property
    def session_cookie(self) -> str:
        return "tracker-dev-session" if self.allow_http_dev else "__Host-tracker-session"

    @model_validator(mode="after")
    def validate_app_origin(self) -> "Settings":
        origin = urlsplit(self.app_origin)
        if (
            not origin.hostname or origin.username or origin.password
            or origin.path or origin.query or origin.fragment
            or origin.scheme not in {"http", "https"}
            or (self.allow_http_dev and (origin.scheme != "http" or origin.hostname not in {"localhost", "127.0.0.1", "::1"}))
        ):
            raise ValueError("Set TRACKER_APP_ORIGIN to the exact HTTPS app origin or enable loopback HTTP development.")
        return self


settings = Settings()
