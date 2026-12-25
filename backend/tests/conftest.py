"""Shared pytest fixtures for CareerOS backend tests."""

from __future__ import annotations

from pathlib import Path

import pytest

from careeros.config import AppConfig
from careeros.storage import SQLiteStorage


@pytest.fixture()
def temp_db_path(tmp_path: Path) -> Path:
    return tmp_path / "careeros_test.db"


@pytest.fixture()
def test_config(temp_db_path: Path) -> AppConfig:
    return AppConfig(
        storage_backend="sqlite",
        sqlite_db_path=str(temp_db_path),
        demo_mode=True,
        dry_run_mode=True,
        auth_mode="local",
        allowed_owner_email="owner@example.com",
        profile_linkedin_url="https://www.linkedin.com/in/careeros-engineer",
        linter_min_words=130,
        linter_max_words=185,
        corporate_followup_days=7,
        academic_followup_days=10,
        quota_hard_cap=400,
        quota_warning_threshold=301,
        quota_lock_threshold=351,
    )


@pytest.fixture()
def prod_config(temp_db_path: Path) -> AppConfig:
    return AppConfig(
        storage_backend="sqlite",
        sqlite_db_path=str(temp_db_path),
        demo_mode=False,
        dry_run_mode=True,
        auth_mode="local",
        allowed_owner_email="owner@example.com",
        profile_linkedin_url="https://www.linkedin.com/in/careeros-engineer",
    )


@pytest.fixture()
def sqlite_repo(temp_db_path: Path) -> SQLiteStorage:
    repo = SQLiteStorage(temp_db_path)
    repo.init_schema()
    try:
        yield repo
    finally:
        repo.close()
