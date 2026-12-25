"""Typed runtime configuration loader for CareerOS."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


def _parse_bool(value: str | None, default: bool) -> bool:
    if value is None:
        return default
    normalized = value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    return default


def _parse_int(value: str | None, default: int) -> int:
    if value is None or not value.strip():
        return default
    return int(value.strip())


def _read_dotenv_file(env_path: Path) -> dict[str, str]:
    """Parse a simple .env file into key-value pairs without overriding os.environ."""
    values: dict[str, str] = {}
    if not env_path.is_file():
        return values
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key:
            values[key] = val
    return values


class AppConfig(BaseModel):
    """Typed CareerOS application configuration loaded from environment variables."""

    model_config = ConfigDict(extra="ignore")

    storage_backend: Literal["sqlite", "firestore"] = "sqlite"
    sqlite_db_path: str = "./data/careeros.db"
    demo_mode: bool = True
    dry_run_mode: bool = True

    auth_mode: Literal["local", "firebase"] = "local"
    allowed_owner_email: str = "owner@example.com"
    profile_linkedin_url: str = "https://www.linkedin.com/in/careeros-engineer"

    linter_min_words: int = Field(default=130, ge=1)
    linter_max_words: int = Field(default=185, ge=1)
    corporate_followup_days: int = Field(default=7, ge=1)
    academic_followup_days: int = Field(default=10, ge=1)

    quota_hard_cap: int = Field(default=400, ge=1)
    quota_warning_threshold: int = Field(default=301, ge=1)
    quota_lock_threshold: int = Field(default=351, ge=1)

    google_sheets_corporate_id: str = ""
    google_sheets_scholarship_id: str = ""
    google_oauth_client_id: str = ""
    google_oauth_client_secret: str = ""
    google_oauth_refresh_token: str = ""
    n8n_webhook_url: str = ""
    n8n_webhook_secret: str = ""
    firebase_project_id: str = ""
    firebase_service_account_json: str = ""
    google_application_credentials: str = ""

    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )

    @classmethod
    def from_env(cls, env_file: Path | str | None = None) -> "AppConfig":
        """Load configuration from environment variables with optional .env fallback."""
        file_values: dict[str, str] = {}
        if env_file is not None:
            file_values = _read_dotenv_file(Path(env_file))
        else:
            for candidate in (Path(".env"), Path("..") / ".env"):
                if candidate.is_file():
                    file_values = _read_dotenv_file(candidate)
                    break

        def get_env(name: str, default: str | None = None) -> str | None:
            if name in os.environ:
                return os.environ[name]
            if name in file_values:
                return file_values[name]
            return default

        raw_storage = (get_env("STORAGE_BACKEND", "sqlite") or "sqlite").strip().lower()
        storage_backend: Literal["sqlite", "firestore"] = (
            "firestore" if raw_storage == "firestore" else "sqlite"
        )

        raw_auth = (get_env("AUTH_MODE", "local") or "local").strip().lower()
        auth_mode: Literal["local", "firebase"] = (
            "firebase" if raw_auth == "firebase" else "local"
        )

        raw_cors = get_env("ALLOWED_ORIGINS") or get_env("CORS_ORIGINS")
        if raw_cors:
            cors_origins = [
                "*" if origin.strip() == "*" else origin.strip().rstrip("/")
                for origin in raw_cors.split(",")
                if origin.strip()
            ]
        else:
            cors_origins = ["http://localhost:3000", "http://127.0.0.1:3000"]

        return cls(
            storage_backend=storage_backend,
            sqlite_db_path=get_env("SQLITE_DB_PATH", "./data/careeros.db") or "./data/careeros.db",
            demo_mode=_parse_bool(get_env("DEMO_MODE"), True),
            dry_run_mode=_parse_bool(get_env("DRY_RUN_MODE"), True),
            auth_mode=auth_mode,
            allowed_owner_email=get_env("ALLOWED_OWNER_EMAIL", "owner@example.com")
            or "owner@example.com",
            profile_linkedin_url=get_env(
                "PROFILE_LINKEDIN_URL", "https://www.linkedin.com/in/careeros-engineer"
            )
            or "https://www.linkedin.com/in/careeros-engineer",
            linter_min_words=_parse_int(get_env("LINTER_MIN_WORDS"), 130),
            linter_max_words=_parse_int(get_env("LINTER_MAX_WORDS"), 185),
            corporate_followup_days=_parse_int(get_env("CORPORATE_FOLLOWUP_DAYS"), 7),
            academic_followup_days=_parse_int(get_env("ACADEMIC_FOLLOWUP_DAYS"), 10),
            quota_hard_cap=_parse_int(get_env("QUOTA_HARD_CAP"), 400),
            quota_warning_threshold=_parse_int(get_env("QUOTA_WARNING_THRESHOLD"), 301),
            quota_lock_threshold=_parse_int(get_env("QUOTA_LOCK_THRESHOLD"), 351),
            google_sheets_corporate_id=get_env("GOOGLE_SHEETS_CORPORATE_ID", "") or "",
            google_sheets_scholarship_id=get_env("GOOGLE_SHEETS_SCHOLARSHIP_ID", "") or "",
            google_oauth_client_id=get_env("GOOGLE_OAUTH_CLIENT_ID", "") or "",
            google_oauth_client_secret=get_env("GOOGLE_OAUTH_CLIENT_SECRET", "") or "",
            google_oauth_refresh_token=get_env("GOOGLE_OAUTH_REFRESH_TOKEN", "") or "",
            n8n_webhook_url=get_env("N8N_WEBHOOK_URL", "") or "",
            n8n_webhook_secret=get_env("N8N_WEBHOOK_SECRET", "") or "",
            firebase_project_id=get_env("FIREBASE_PROJECT_ID", "") or "",
            firebase_service_account_json=get_env("FIREBASE_SERVICE_ACCOUNT_JSON", "") or "",
            google_application_credentials=get_env("GOOGLE_APPLICATION_CREDENTIALS", "") or "",
            cors_origins=cors_origins,
        )
