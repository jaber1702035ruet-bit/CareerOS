"""Persistence repository layer supporting SQLite (WAL) and Cloud Firestore."""

from __future__ import annotations

import json
import sqlite3
import threading
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any

from careeros.config import AppConfig
from careeros.models import (
    DraftRecord,
    InterviewPrepRecord,
    InterviewQuestionItem,
    LintEvaluateResult,
    SendLogRecord,
    SyncResult,
    TargetRecord,
    TargetStatus,
    Track,
    WorkspaceSettings,
    ensure_utc,
    utc_now,
)


def _to_iso(dt: Any) -> str | None:
    normalized = ensure_utc(dt)
    return normalized.isoformat() if normalized is not None else None


class StorageRepository(ABC):
    """Abstract storage contract implemented by SQLite and Cloud Firestore backends."""

    @abstractmethod
    def init_schema(self) -> None:
        """Initialize tables/indexes if needed."""

    @abstractmethod
    def get_settings(self, config: AppConfig) -> WorkspaceSettings:
        """Fetch persisted workspace settings or bootstrap defaults from AppConfig."""

    @abstractmethod
    def save_settings(self, settings: WorkspaceSettings) -> WorkspaceSettings:
        """Persist workspace settings."""

    @abstractmethod
    def list_targets(
        self,
        include_demo: bool = True,
        track: Track | None = None,
        status: TargetStatus | None = None,
    ) -> list[TargetRecord]:
        """List targets filtered by demo visibility and optional track/status."""

    @abstractmethod
    def get_target(self, target_id: str, include_demo: bool = True) -> TargetRecord | None:
        """Fetch a single target by ID."""

    @abstractmethod
    def upsert_target(self, target: TargetRecord) -> TargetRecord:
        """Insert or update a target record."""

    @abstractmethod
    def delete_target(self, target_id: str) -> bool:
        """Delete a target record (send_logs remain append-only)."""

    @abstractmethod
    def list_drafts(
        self,
        include_demo: bool = True,
        target_id: str | None = None,
    ) -> list[DraftRecord]:
        """List drafts filtered by demo visibility and optional target_id."""

    @abstractmethod
    def get_draft(self, draft_id: str, include_demo: bool = True) -> DraftRecord | None:
        """Fetch a draft by ID."""

    @abstractmethod
    def get_draft_by_target(
        self, target_id: str, include_demo: bool = True
    ) -> DraftRecord | None:
        """Fetch the latest draft associated with target_id."""

    @abstractmethod
    def upsert_draft(self, draft: DraftRecord) -> DraftRecord:
        """Insert or update a draft record."""

    @abstractmethod
    def list_send_logs(self, include_demo: bool = True) -> list[SendLogRecord]:
        """List immutable send logs ordered newest first."""

    @abstractmethod
    def get_send_log(self, log_id: str) -> SendLogRecord | None:
        """Fetch a send log by ID (used for idempotent seed/sync deduplication)."""

    @abstractmethod
    def append_send_log(self, log: SendLogRecord) -> SendLogRecord:
        """Append a new immutable send log record (strictly append-only)."""

    @abstractmethod
    def list_interview_preps(self, include_demo: bool = True) -> list[InterviewPrepRecord]:
        """List persisted interview prep workspaces."""

    @abstractmethod
    def get_interview_prep(
        self, target_id: str, include_demo: bool = True
    ) -> InterviewPrepRecord | None:
        """Fetch interview prep by target_id."""

    @abstractmethod
    def upsert_interview_prep(self, prep: InterviewPrepRecord) -> InterviewPrepRecord:
        """Insert or update interview prep record."""

    @abstractmethod
    def append_sync_event(self, event_id: str, result: SyncResult) -> None:
        """Append an immutable sync event audit record."""


class SQLiteStorage(StorageRepository):
    """Thread-safe SQLite repository with WAL mode and append-only send_logs triggers."""

    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        self._lock = threading.RLock()
        if str(self.db_path) != ":memory:":
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(
            str(self.db_path),
            check_same_thread=False,
            timeout=30.0,
        )
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL;")
            self._conn.execute("PRAGMA synchronous=NORMAL;")
            self._conn.execute("PRAGMA foreign_keys=ON;")

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def init_schema(self) -> None:
        with self._lock:
            cur = self._conn.cursor()
            cur.executescript(
                """
                CREATE TABLE IF NOT EXISTS settings (
                    id TEXT PRIMARY KEY,
                    demo_mode INTEGER NOT NULL,
                    dry_run_mode INTEGER NOT NULL,
                    profile_linkedin_url TEXT NOT NULL,
                    linter_min_words INTEGER NOT NULL,
                    linter_max_words INTEGER NOT NULL,
                    corporate_followup_days INTEGER NOT NULL,
                    academic_followup_days INTEGER NOT NULL,
                    quota_hard_cap INTEGER NOT NULL,
                    quota_warning_threshold INTEGER NOT NULL,
                    quota_lock_threshold INTEGER NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS targets (
                    id TEXT PRIMARY KEY,
                    track TEXT NOT NULL,
                    organization_name TEXT NOT NULL,
                    role_or_program TEXT NOT NULL,
                    contact_name TEXT NOT NULL,
                    contact_email TEXT NOT NULL,
                    country TEXT NOT NULL,
                    city TEXT NOT NULL,
                    job_url TEXT NOT NULL,
                    job_description TEXT NOT NULL,
                    status TEXT NOT NULL,
                    visa_verdict TEXT NOT NULL,
                    visa_reasons_json TEXT NOT NULL,
                    region_tags_json TEXT NOT NULL,
                    europass_required INTEGER NOT NULL,
                    notes TEXT NOT NULL,
                    followup_days INTEGER,
                    sent_at TEXT,
                    last_followup_at TEXT,
                    followup_count INTEGER NOT NULL DEFAULT 0,
                    replied_at TEXT,
                    source TEXT NOT NULL,
                    external_row_id TEXT,
                    duplicate_override INTEGER NOT NULL DEFAULT 0,
                    demo_record INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_targets_filter
                    ON targets (demo_record, track, status, updated_at DESC);

                CREATE TABLE IF NOT EXISTS drafts (
                    id TEXT PRIMARY KEY,
                    target_id TEXT NOT NULL,
                    track TEXT NOT NULL,
                    subject TEXT NOT NULL,
                    body TEXT NOT NULL,
                    checklist_json TEXT NOT NULL,
                    lint_result_json TEXT,
                    lint_passed INTEGER NOT NULL DEFAULT 0,
                    checklist_complete INTEGER NOT NULL DEFAULT 0,
                    demo_record INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_drafts_target
                    ON drafts (target_id, demo_record, updated_at DESC);

                CREATE TABLE IF NOT EXISTS send_logs (
                    id TEXT PRIMARY KEY,
                    target_id TEXT NOT NULL,
                    draft_id TEXT,
                    track TEXT NOT NULL,
                    organization_name TEXT NOT NULL,
                    contact_email TEXT NOT NULL,
                    subject TEXT NOT NULL,
                    status TEXT NOT NULL,
                    source TEXT NOT NULL,
                    external_message_id TEXT,
                    sent_at TEXT NOT NULL,
                    demo_record INTEGER NOT NULL DEFAULT 0
                );

                CREATE INDEX IF NOT EXISTS idx_send_logs_quota
                    ON send_logs (status, sent_at DESC);

                CREATE TRIGGER IF NOT EXISTS trg_send_logs_no_update
                BEFORE UPDATE ON send_logs
                BEGIN
                    SELECT RAISE(ABORT, 'send_logs is strictly append-only');
                END;

                CREATE TRIGGER IF NOT EXISTS trg_send_logs_no_delete
                BEFORE DELETE ON send_logs
                BEGIN
                    SELECT RAISE(ABORT, 'send_logs is strictly append-only');
                END;

                CREATE TABLE IF NOT EXISTS interview_preps (
                    id TEXT PRIMARY KEY,
                    target_id TEXT NOT NULL UNIQUE,
                    organization_name TEXT NOT NULL,
                    role_or_program TEXT NOT NULL,
                    track TEXT NOT NULL,
                    interview_date TEXT,
                    interviewer_name TEXT NOT NULL,
                    meeting_link TEXT NOT NULL,
                    star_stories_json TEXT NOT NULL,
                    technical_focus_areas_json TEXT NOT NULL,
                    question_bank_json TEXT NOT NULL,
                    prep_notes TEXT NOT NULL,
                    demo_record INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_interview_preps_target
                    ON interview_preps (target_id, demo_record);

                CREATE TABLE IF NOT EXISTS sync_events (
                    id TEXT PRIMARY KEY,
                    synced_at TEXT NOT NULL,
                    dry_run INTEGER NOT NULL,
                    payload_json TEXT NOT NULL
                );

                CREATE TRIGGER IF NOT EXISTS trg_sync_events_no_update
                BEFORE UPDATE ON sync_events
                BEGIN
                    SELECT RAISE(ABORT, 'sync_events is strictly append-only');
                END;

                CREATE TRIGGER IF NOT EXISTS trg_sync_events_no_delete
                BEFORE DELETE ON sync_events
                BEGIN
                    SELECT RAISE(ABORT, 'sync_events is strictly append-only');
                END;
                """
            )
            self._conn.commit()

    def get_settings(self, config: AppConfig) -> WorkspaceSettings:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM settings WHERE id = 'workspace'"
            ).fetchone()
            if row is not None:
                return WorkspaceSettings(
                    id=row["id"],
                    demo_mode=bool(row["demo_mode"]),
                    dry_run_mode=bool(row["dry_run_mode"]),
                    profile_linkedin_url=row["profile_linkedin_url"],
                    linter_min_words=int(row["linter_min_words"]),
                    linter_max_words=int(row["linter_max_words"]),
                    corporate_followup_days=int(row["corporate_followup_days"]),
                    academic_followup_days=int(row["academic_followup_days"]),
                    quota_hard_cap=int(row["quota_hard_cap"]),
                    quota_warning_threshold=int(row["quota_warning_threshold"]),
                    quota_lock_threshold=int(row["quota_lock_threshold"]),
                    updated_at=ensure_utc(row["updated_at"]) or utc_now(),
                )

            defaults = WorkspaceSettings(
                id="workspace",
                demo_mode=config.demo_mode,
                dry_run_mode=config.dry_run_mode,
                profile_linkedin_url=config.profile_linkedin_url,
                linter_min_words=config.linter_min_words,
                linter_max_words=config.linter_max_words,
                corporate_followup_days=config.corporate_followup_days,
                academic_followup_days=config.academic_followup_days,
                quota_hard_cap=config.quota_hard_cap,
                quota_warning_threshold=config.quota_warning_threshold,
                quota_lock_threshold=config.quota_lock_threshold,
                updated_at=utc_now(),
            )
            return self.save_settings(defaults)

    def save_settings(self, settings: WorkspaceSettings) -> WorkspaceSettings:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO settings (
                    id, demo_mode, dry_run_mode, profile_linkedin_url,
                    linter_min_words, linter_max_words,
                    corporate_followup_days, academic_followup_days,
                    quota_hard_cap, quota_warning_threshold, quota_lock_threshold,
                    updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    demo_mode = excluded.demo_mode,
                    dry_run_mode = excluded.dry_run_mode,
                    profile_linkedin_url = excluded.profile_linkedin_url,
                    linter_min_words = excluded.linter_min_words,
                    linter_max_words = excluded.linter_max_words,
                    corporate_followup_days = excluded.corporate_followup_days,
                    academic_followup_days = excluded.academic_followup_days,
                    quota_hard_cap = excluded.quota_hard_cap,
                    quota_warning_threshold = excluded.quota_warning_threshold,
                    quota_lock_threshold = excluded.quota_lock_threshold,
                    updated_at = excluded.updated_at
                """,
                (
                    settings.id,
                    int(settings.demo_mode),
                    int(settings.dry_run_mode),
                    settings.profile_linkedin_url,
                    settings.linter_min_words,
                    settings.linter_max_words,
                    settings.corporate_followup_days,
                    settings.academic_followup_days,
                    settings.quota_hard_cap,
                    settings.quota_warning_threshold,
                    settings.quota_lock_threshold,
                    _to_iso(settings.updated_at),
                ),
            )
            self._conn.commit()
            return settings

    @staticmethod
    def _row_to_target(row: sqlite3.Row) -> TargetRecord:
        return TargetRecord(
            id=row["id"],
            track=row["track"],
            organization_name=row["organization_name"],
            role_or_program=row["role_or_program"],
            contact_name=row["contact_name"],
            contact_email=row["contact_email"],
            country=row["country"],
            city=row["city"],
            job_url=row["job_url"],
            job_description=row["job_description"],
            status=row["status"],
            visa_verdict=row["visa_verdict"],
            visa_reasons=json.loads(row["visa_reasons_json"]),
            region_tags=json.loads(row["region_tags_json"]),
            europass_required=bool(row["europass_required"]),
            notes=row["notes"],
            followup_days=row["followup_days"],
            sent_at=row["sent_at"],
            last_followup_at=row["last_followup_at"],
            followup_count=int(row["followup_count"]),
            replied_at=row["replied_at"],
            source=row["source"],
            external_row_id=row["external_row_id"],
            duplicate_override=bool(row["duplicate_override"]),
            demo_record=bool(row["demo_record"]),
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    def list_targets(
        self,
        include_demo: bool = True,
        track: Track | None = None,
        status: TargetStatus | None = None,
    ) -> list[TargetRecord]:
        clauses: list[str] = []
        params: list[Any] = []
        if not include_demo:
            clauses.append("demo_record = 0")
        if track is not None:
            clauses.append("track = ?")
            params.append(track)
        if status is not None:
            clauses.append("status = ?")
            params.append(status)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM targets {where_sql} ORDER BY updated_at DESC, id ASC"
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
            return [self._row_to_target(row) for row in rows]

    def get_target(self, target_id: str, include_demo: bool = True) -> TargetRecord | None:
        with self._lock:
            if include_demo:
                row = self._conn.execute(
                    "SELECT * FROM targets WHERE id = ?", (target_id,)
                ).fetchone()
            else:
                row = self._conn.execute(
                    "SELECT * FROM targets WHERE id = ? AND demo_record = 0",
                    (target_id,),
                ).fetchone()
            return self._row_to_target(row) if row is not None else None

    def upsert_target(self, target: TargetRecord) -> TargetRecord:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO targets (
                    id, track, organization_name, role_or_program,
                    contact_name, contact_email, country, city,
                    job_url, job_description, status, visa_verdict,
                    visa_reasons_json, region_tags_json, europass_required,
                    notes, followup_days, sent_at, last_followup_at,
                    followup_count, replied_at, source, external_row_id,
                    duplicate_override, demo_record, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    track = excluded.track,
                    organization_name = excluded.organization_name,
                    role_or_program = excluded.role_or_program,
                    contact_name = excluded.contact_name,
                    contact_email = excluded.contact_email,
                    country = excluded.country,
                    city = excluded.city,
                    job_url = excluded.job_url,
                    job_description = excluded.job_description,
                    status = excluded.status,
                    visa_verdict = excluded.visa_verdict,
                    visa_reasons_json = excluded.visa_reasons_json,
                    region_tags_json = excluded.region_tags_json,
                    europass_required = excluded.europass_required,
                    notes = excluded.notes,
                    followup_days = excluded.followup_days,
                    sent_at = excluded.sent_at,
                    last_followup_at = excluded.last_followup_at,
                    followup_count = excluded.followup_count,
                    replied_at = excluded.replied_at,
                    source = excluded.source,
                    external_row_id = excluded.external_row_id,
                    duplicate_override = excluded.duplicate_override,
                    demo_record = excluded.demo_record,
                    updated_at = excluded.updated_at
                """,
                (
                    target.id,
                    target.track,
                    target.organization_name,
                    target.role_or_program,
                    target.contact_name,
                    target.contact_email,
                    target.country,
                    target.city,
                    target.job_url,
                    target.job_description,
                    target.status,
                    target.visa_verdict,
                    json.dumps(target.visa_reasons),
                    json.dumps(target.region_tags),
                    int(target.europass_required),
                    target.notes,
                    target.followup_days,
                    _to_iso(target.sent_at),
                    _to_iso(target.last_followup_at),
                    target.followup_count,
                    _to_iso(target.replied_at),
                    target.source,
                    target.external_row_id,
                    int(target.duplicate_override),
                    int(target.demo_record),
                    _to_iso(target.created_at),
                    _to_iso(target.updated_at),
                ),
            )
            self._conn.commit()
            return target

    def delete_target(self, target_id: str) -> bool:
        with self._lock:
            self._conn.execute("DELETE FROM drafts WHERE target_id = ?", (target_id,))
            self._conn.execute(
                "DELETE FROM interview_preps WHERE target_id = ?", (target_id,)
            )
            cur = self._conn.execute("DELETE FROM targets WHERE id = ?", (target_id,))
            self._conn.commit()
            return cur.rowcount > 0

    @staticmethod
    def _row_to_draft(row: sqlite3.Row) -> DraftRecord:
        lint_raw = row["lint_result_json"]
        lint_result = (
            LintEvaluateResult.model_validate(json.loads(lint_raw)) if lint_raw else None
        )
        return DraftRecord(
            id=row["id"],
            target_id=row["target_id"],
            track=row["track"],
            subject=row["subject"],
            body=row["body"],
            checklist=json.loads(row["checklist_json"]),
            lint_result=lint_result,
            lint_passed=bool(row["lint_passed"]),
            checklist_complete=bool(row["checklist_complete"]),
            demo_record=bool(row["demo_record"]),
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    def list_drafts(
        self,
        include_demo: bool = True,
        target_id: str | None = None,
    ) -> list[DraftRecord]:
        clauses: list[str] = []
        params: list[Any] = []
        if not include_demo:
            clauses.append("demo_record = 0")
        if target_id is not None:
            clauses.append("target_id = ?")
            params.append(target_id)
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM drafts {where_sql} ORDER BY updated_at DESC, id ASC"
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
            return [self._row_to_draft(row) for row in rows]

    def get_draft(self, draft_id: str, include_demo: bool = True) -> DraftRecord | None:
        with self._lock:
            if include_demo:
                row = self._conn.execute(
                    "SELECT * FROM drafts WHERE id = ?", (draft_id,)
                ).fetchone()
            else:
                row = self._conn.execute(
                    "SELECT * FROM drafts WHERE id = ? AND demo_record = 0",
                    (draft_id,),
                ).fetchone()
            return self._row_to_draft(row) if row is not None else None

    def get_draft_by_target(
        self, target_id: str, include_demo: bool = True
    ) -> DraftRecord | None:
        with self._lock:
            if include_demo:
                row = self._conn.execute(
                    "SELECT * FROM drafts WHERE target_id = ? ORDER BY updated_at DESC LIMIT 1",
                    (target_id,),
                ).fetchone()
            else:
                row = self._conn.execute(
                    "SELECT * FROM drafts WHERE target_id = ? AND demo_record = 0 ORDER BY updated_at DESC LIMIT 1",
                    (target_id,),
                ).fetchone()
            return self._row_to_draft(row) if row is not None else None

    def upsert_draft(self, draft: DraftRecord) -> DraftRecord:
        lint_json = (
            json.dumps(draft.lint_result.model_dump(mode="json"))
            if draft.lint_result is not None
            else None
        )
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO drafts (
                    id, target_id, track, subject, body, checklist_json,
                    lint_result_json, lint_passed, checklist_complete,
                    demo_record, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    target_id = excluded.target_id,
                    track = excluded.track,
                    subject = excluded.subject,
                    body = excluded.body,
                    checklist_json = excluded.checklist_json,
                    lint_result_json = excluded.lint_result_json,
                    lint_passed = excluded.lint_passed,
                    checklist_complete = excluded.checklist_complete,
                    demo_record = excluded.demo_record,
                    updated_at = excluded.updated_at
                """,
                (
                    draft.id,
                    draft.target_id,
                    draft.track,
                    draft.subject,
                    draft.body,
                    json.dumps(draft.checklist),
                    lint_json,
                    int(draft.lint_passed),
                    int(draft.checklist_complete),
                    int(draft.demo_record),
                    _to_iso(draft.created_at),
                    _to_iso(draft.updated_at),
                ),
            )
            self._conn.commit()
            return draft

    @staticmethod
    def _row_to_send_log(row: sqlite3.Row) -> SendLogRecord:
        return SendLogRecord(
            id=row["id"],
            target_id=row["target_id"],
            draft_id=row["draft_id"],
            track=row["track"],
            organization_name=row["organization_name"],
            contact_email=row["contact_email"],
            subject=row["subject"],
            status=row["status"],
            source=row["source"],
            external_message_id=row["external_message_id"],
            sent_at=row["sent_at"],
            demo_record=bool(row["demo_record"]),
        )

    def list_send_logs(self, include_demo: bool = True) -> list[SendLogRecord]:
        sql = (
            "SELECT * FROM send_logs ORDER BY sent_at DESC, id ASC"
            if include_demo
            else "SELECT * FROM send_logs WHERE demo_record = 0 ORDER BY sent_at DESC, id ASC"
        )
        with self._lock:
            rows = self._conn.execute(sql).fetchall()
            return [self._row_to_send_log(row) for row in rows]

    def get_send_log(self, log_id: str) -> SendLogRecord | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM send_logs WHERE id = ?", (log_id,)
            ).fetchone()
            return self._row_to_send_log(row) if row is not None else None

    def append_send_log(self, log: SendLogRecord) -> SendLogRecord:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO send_logs (
                    id, target_id, draft_id, track, organization_name,
                    contact_email, subject, status, source,
                    external_message_id, sent_at, demo_record
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    log.id,
                    log.target_id,
                    log.draft_id,
                    log.track,
                    log.organization_name,
                    log.contact_email,
                    log.subject,
                    log.status,
                    log.source,
                    log.external_message_id,
                    _to_iso(log.sent_at),
                    int(log.demo_record),
                ),
            )
            self._conn.commit()
            return log

    @staticmethod
    def _row_to_interview_prep(row: sqlite3.Row) -> InterviewPrepRecord:
        raw_questions = json.loads(row["question_bank_json"])
        questions = [InterviewQuestionItem.model_validate(item) for item in raw_questions]
        return InterviewPrepRecord(
            id=row["id"],
            target_id=row["target_id"],
            organization_name=row["organization_name"],
            role_or_program=row["role_or_program"],
            track=row["track"],
            interview_date=row["interview_date"],
            interviewer_name=row["interviewer_name"],
            meeting_link=row["meeting_link"],
            star_stories=json.loads(row["star_stories_json"]),
            technical_focus_areas=json.loads(row["technical_focus_areas_json"]),
            question_bank=questions,
            prep_notes=row["prep_notes"],
            demo_record=bool(row["demo_record"]),
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    def list_interview_preps(self, include_demo: bool = True) -> list[InterviewPrepRecord]:
        sql = (
            "SELECT * FROM interview_preps ORDER BY updated_at DESC, id ASC"
            if include_demo
            else "SELECT * FROM interview_preps WHERE demo_record = 0 ORDER BY updated_at DESC, id ASC"
        )
        with self._lock:
            rows = self._conn.execute(sql).fetchall()
            return [self._row_to_interview_prep(row) for row in rows]

    def get_interview_prep(
        self, target_id: str, include_demo: bool = True
    ) -> InterviewPrepRecord | None:
        with self._lock:
            if include_demo:
                row = self._conn.execute(
                    "SELECT * FROM interview_preps WHERE target_id = ?", (target_id,)
                ).fetchone()
            else:
                row = self._conn.execute(
                    "SELECT * FROM interview_preps WHERE target_id = ? AND demo_record = 0",
                    (target_id,),
                ).fetchone()
            return self._row_to_interview_prep(row) if row is not None else None

    def upsert_interview_prep(self, prep: InterviewPrepRecord) -> InterviewPrepRecord:
        questions_json = json.dumps(
            [q.model_dump(mode="json") for q in prep.question_bank]
        )
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO interview_preps (
                    id, target_id, organization_name, role_or_program, track,
                    interview_date, interviewer_name, meeting_link,
                    star_stories_json, technical_focus_areas_json,
                    question_bank_json, prep_notes, demo_record,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(target_id) DO UPDATE SET
                    organization_name = excluded.organization_name,
                    role_or_program = excluded.role_or_program,
                    track = excluded.track,
                    interview_date = excluded.interview_date,
                    interviewer_name = excluded.interviewer_name,
                    meeting_link = excluded.meeting_link,
                    star_stories_json = excluded.star_stories_json,
                    technical_focus_areas_json = excluded.technical_focus_areas_json,
                    question_bank_json = excluded.question_bank_json,
                    prep_notes = excluded.prep_notes,
                    demo_record = excluded.demo_record,
                    updated_at = excluded.updated_at
                """,
                (
                    prep.id,
                    prep.target_id,
                    prep.organization_name,
                    prep.role_or_program,
                    prep.track,
                    _to_iso(prep.interview_date),
                    prep.interviewer_name,
                    prep.meeting_link,
                    json.dumps(prep.star_stories),
                    json.dumps(prep.technical_focus_areas),
                    questions_json,
                    prep.prep_notes,
                    int(prep.demo_record),
                    _to_iso(prep.created_at),
                    _to_iso(prep.updated_at),
                ),
            )
            self._conn.commit()
            return prep

    def append_sync_event(self, event_id: str, result: SyncResult) -> None:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO sync_events (id, synced_at, dry_run, payload_json)
                VALUES (?, ?, ?, ?)
                """,
                (
                    event_id,
                    _to_iso(result.synced_at),
                    int(result.dry_run),
                    json.dumps(result.model_dump(mode="json")),
                ),
            )
            self._conn.commit()


class FirestoreStorage(StorageRepository):
    """Cloud Firestore adapter compatible with firestore.rules and firestore.indexes.json."""

    def __init__(self, project_id: str = "") -> None:
        try:
            import firebase_admin  # type: ignore[import-not-found]
            from firebase_admin import firestore  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError(
                "firebase-admin is required when STORAGE_BACKEND=firestore"
            ) from exc

        if not firebase_admin._apps:
            options = {"projectId": project_id} if project_id else None
            firebase_admin.initialize_app(options=options)
        self._db = firestore.client()

    def init_schema(self) -> None:
        # Firestore collections & indexes are managed declaratively via firestore.indexes.json.
        return None

    def get_settings(self, config: AppConfig) -> WorkspaceSettings:
        doc = self._db.collection("settings").document("workspace").get()
        if doc.exists:
            return WorkspaceSettings.model_validate(doc.to_dict())
        defaults = WorkspaceSettings(
            id="workspace",
            demo_mode=config.demo_mode,
            dry_run_mode=config.dry_run_mode,
            profile_linkedin_url=config.profile_linkedin_url,
            linter_min_words=config.linter_min_words,
            linter_max_words=config.linter_max_words,
            corporate_followup_days=config.corporate_followup_days,
            academic_followup_days=config.academic_followup_days,
            quota_hard_cap=config.quota_hard_cap,
            quota_warning_threshold=config.quota_warning_threshold,
            quota_lock_threshold=config.quota_lock_threshold,
            updated_at=utc_now(),
        )
        return self.save_settings(defaults)

    def save_settings(self, settings: WorkspaceSettings) -> WorkspaceSettings:
        self._db.collection("settings").document("workspace").set(
            settings.model_dump(mode="json")
        )
        return settings

    def list_targets(
        self,
        include_demo: bool = True,
        track: Track | None = None,
        status: TargetStatus | None = None,
    ) -> list[TargetRecord]:
        query = self._db.collection("targets")
        if not include_demo:
            query = query.where("demo_record", "==", False)
        if track is not None:
            query = query.where("track", "==", track)
        if status is not None:
            query = query.where("status", "==", status)
        docs = [TargetRecord.model_validate(doc.to_dict()) for doc in query.stream()]
        docs.sort(key=lambda item: item.updated_at, reverse=True)
        return docs

    def get_target(self, target_id: str, include_demo: bool = True) -> TargetRecord | None:
        doc = self._db.collection("targets").document(target_id).get()
        if not doc.exists:
            return None
        record = TargetRecord.model_validate(doc.to_dict())
        if not include_demo and record.demo_record:
            return None
        return record

    def upsert_target(self, target: TargetRecord) -> TargetRecord:
        self._db.collection("targets").document(target.id).set(
            target.model_dump(mode="json")
        )
        return target

    def delete_target(self, target_id: str) -> bool:
        ref = self._db.collection("targets").document(target_id)
        if not ref.get().exists:
            return False
        ref.delete()
        return True

    def list_drafts(
        self,
        include_demo: bool = True,
        target_id: str | None = None,
    ) -> list[DraftRecord]:
        query = self._db.collection("drafts")
        if not include_demo:
            query = query.where("demo_record", "==", False)
        if target_id is not None:
            query = query.where("target_id", "==", target_id)
        docs = [DraftRecord.model_validate(doc.to_dict()) for doc in query.stream()]
        docs.sort(key=lambda item: item.updated_at, reverse=True)
        return docs

    def get_draft(self, draft_id: str, include_demo: bool = True) -> DraftRecord | None:
        doc = self._db.collection("drafts").document(draft_id).get()
        if not doc.exists:
            return None
        record = DraftRecord.model_validate(doc.to_dict())
        if not include_demo and record.demo_record:
            return None
        return record

    def get_draft_by_target(
        self, target_id: str, include_demo: bool = True
    ) -> DraftRecord | None:
        drafts = self.list_drafts(include_demo=include_demo, target_id=target_id)
        return drafts[0] if drafts else None

    def upsert_draft(self, draft: DraftRecord) -> DraftRecord:
        self._db.collection("drafts").document(draft.id).set(
            draft.model_dump(mode="json")
        )
        return draft

    def list_send_logs(self, include_demo: bool = True) -> list[SendLogRecord]:
        query = self._db.collection("send_logs")
        if not include_demo:
            query = query.where("demo_record", "==", False)
        docs = [SendLogRecord.model_validate(doc.to_dict()) for doc in query.stream()]
        docs.sort(key=lambda item: item.sent_at, reverse=True)
        return docs

    def get_send_log(self, log_id: str) -> SendLogRecord | None:
        doc = self._db.collection("send_logs").document(log_id).get()
        if not doc.exists:
            return None
        return SendLogRecord.model_validate(doc.to_dict())

    def append_send_log(self, log: SendLogRecord) -> SendLogRecord:
        # Strictly append-only: use create() to fail if document already exists.
        self._db.collection("send_logs").document(log.id).create(
            log.model_dump(mode="json")
        )
        return log

    def list_interview_preps(self, include_demo: bool = True) -> list[InterviewPrepRecord]:
        query = self._db.collection("interview_preps")
        if not include_demo:
            query = query.where("demo_record", "==", False)
        docs = [InterviewPrepRecord.model_validate(doc.to_dict()) for doc in query.stream()]
        docs.sort(key=lambda item: item.updated_at, reverse=True)
        return docs

    def get_interview_prep(
        self, target_id: str, include_demo: bool = True
    ) -> InterviewPrepRecord | None:
        doc = self._db.collection("interview_preps").document(target_id).get()
        if not doc.exists:
            return None
        record = InterviewPrepRecord.model_validate(doc.to_dict())
        if not include_demo and record.demo_record:
            return None
        return record

    def upsert_interview_prep(self, prep: InterviewPrepRecord) -> InterviewPrepRecord:
        self._db.collection("interview_preps").document(prep.target_id).set(
            prep.model_dump(mode="json")
        )
        return prep

    def append_sync_event(self, event_id: str, result: SyncResult) -> None:
        self._db.collection("sync_events").document(event_id).create(
            result.model_dump(mode="json")
        )


def create_storage_repository(config: AppConfig) -> StorageRepository:
    """Instantiate configured SQLite or Firestore storage repository."""
    if config.storage_backend == "firestore":
        repo: StorageRepository = FirestoreStorage(project_id=config.firebase_project_id)
    else:
        repo = SQLiteStorage(db_path=config.sqlite_db_path)
    repo.init_schema()
    return repo
