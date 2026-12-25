"""Tests for SQLite WAL persistence, append-only send_logs, seeding, and demo isolation."""

from __future__ import annotations

import sqlite3
from datetime import datetime, timezone

import pytest

from careeros.config import AppConfig
from careeros.engines.email_linter import lint_email
from careeros.models import SendLogRecord, TargetRecord, utc_now
from careeros.seed import seed_demo_data
from careeros.storage import SQLiteStorage


def test_sqlite_wal_mode_and_append_only_send_logs(sqlite_repo: SQLiteStorage) -> None:
    mode_row = sqlite_repo._conn.execute("PRAGMA journal_mode;").fetchone()
    assert mode_row is not None
    assert str(mode_row[0]).lower() == "wal"

    log = SendLogRecord(
        id="immutable-log-1",
        target_id="tgt-1",
        track="corporate",
        organization_name="Immutable Robotics GmbH",
        contact_email="jobs@immutable.example",
        subject="Application",
        status="sent",
        sent_at=utc_now(),
        demo_record=False,
    )
    sqlite_repo.append_send_log(log)

    with pytest.raises(sqlite3.DatabaseError, match="append-only"):
        sqlite_repo._conn.execute(
            "UPDATE send_logs SET status = 'dry_run' WHERE id = 'immutable-log-1'"
        )

    with pytest.raises(sqlite3.DatabaseError, match="append-only"):
        sqlite_repo._conn.execute(
            "DELETE FROM send_logs WHERE id = 'immutable-log-1'"
        )


def test_seed_demo_data_is_idempotent_and_drafts_pass_linter(
    sqlite_repo: SQLiteStorage, test_config: AppConfig
) -> None:
    first = seed_demo_data(sqlite_repo, test_config)
    assert first["targets_created"] >= 10
    assert first["drafts_created"] == 2
    assert first["preps_created"] == 2
    assert first["send_logs_created"] == 12

    second = seed_demo_data(sqlite_repo, test_config)
    assert second == {
        "targets_created": 0,
        "drafts_created": 0,
        "preps_created": 0,
        "send_logs_created": 0,
    }

    drafts = sqlite_repo.list_drafts(include_demo=True)
    assert len(drafts) == 2
    for draft in drafts:
        res = lint_email(
            track=draft.track,
            body=draft.body,
            linkedin_url=test_config.profile_linkedin_url,
            min_words=test_config.linter_min_words,
            max_words=test_config.linter_max_words,
            checklist=draft.checklist,
        )
        assert res.passed is True, f"Demo draft {draft.id} failed lint: {res.issues}"
        assert res.checklist_complete is True


def test_demo_mode_false_hides_all_demo_records(
    sqlite_repo: SQLiteStorage, test_config: AppConfig
) -> None:
    seed_demo_data(sqlite_repo, test_config)

    now = datetime(2026, 12, 25, 10, 0, tzinfo=timezone.utc)
    prod_target = TargetRecord(
        id="prod-tgt-001",
        track="corporate",
        organization_name="Clean Production GmbH",
        role_or_program="Quality Systems Lead",
        contact_email="jobs@clean-prod.example",
        country="Germany",
        status="Discovered",
        demo_record=False,
        created_at=now,
        updated_at=now,
    )
    sqlite_repo.upsert_target(prod_target)
    sqlite_repo.append_send_log(
        SendLogRecord(
            id="prod-log-001",
            target_id="prod-tgt-001",
            track="corporate",
            organization_name="Clean Production GmbH",
            contact_email="jobs@clean-prod.example",
            subject="Application",
            status="sent",
            sent_at=now,
            demo_record=False,
        )
    )

    # With include_demo=False, ONLY production records are visible
    visible_targets = sqlite_repo.list_targets(include_demo=False)
    assert [t.id for t in visible_targets] == ["prod-tgt-001"]
    assert sqlite_repo.get_target("seed-corp-001", include_demo=False) is None
    assert sqlite_repo.list_drafts(include_demo=False) == []
    assert sqlite_repo.list_interview_preps(include_demo=False) == []
    visible_logs = sqlite_repo.list_send_logs(include_demo=False)
    assert [l.id for l in visible_logs] == ["prod-log-001"]
