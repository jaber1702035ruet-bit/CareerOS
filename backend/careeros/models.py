"""Pydantic v2 domain models and DTOs for CareerOS."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Track = Literal["corporate", "scholarship"]

TargetStatus = Literal[
    "Discovered",
    "Filtered",
    "Drafted",
    "Sent",
    "Follow-Up Due",
    "Replied",
    "Interview",
    "Offer / Accepted",
    "Archived",
]

TARGET_STATUSES: tuple[TargetStatus, ...] = (
    "Discovered",
    "Filtered",
    "Drafted",
    "Sent",
    "Follow-Up Due",
    "Replied",
    "Interview",
    "Offer / Accepted",
    "Archived",
)

VisaVerdict = Literal["PASS", "BLOCK", "SKIP", "BLOCK/SKIP"]
QuotaZone = Literal["GREEN", "AMBER", "RED"]
QuestionCategory = Literal[
    "industrial_qc",
    "foundry_machining",
    "process_development",
    "thermal_mechanical_thesis",
    "behavioral_star",
]


def utc_now() -> datetime:
    """Return timezone-aware current UTC datetime."""
    return datetime.now(timezone.utc)


def ensure_utc(value: datetime | str | None) -> datetime | None:
    """Normalize a datetime or ISO-8601 string into timezone-aware UTC."""
    if value is None:
        return None
    if isinstance(value, str):
        raw = value.strip()
        if raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        dt = datetime.fromisoformat(raw)
    else:
        dt = value
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def new_id(prefix: str) -> str:
    """Generate a compact prefixed UUID identifier."""
    return f"{prefix}_{uuid4().hex[:12]}"


class CareerOSBaseModel(BaseModel):
    """Base Pydantic v2 model with strict UTC serialization settings."""

    model_config = ConfigDict(
        extra="ignore",
        populate_by_name=True,
        str_strip_whitespace=False,
    )


class TargetRecord(CareerOSBaseModel):
    """Tracked job or 2027 scholarship outreach target."""

    id: str
    track: Track
    organization_name: str
    role_or_program: str
    contact_name: str = ""
    contact_email: str = ""
    country: str = ""
    city: str = ""
    job_url: str = ""
    job_description: str = ""
    status: TargetStatus = "Discovered"
    visa_verdict: VisaVerdict = "PASS"
    visa_reasons: list[str] = Field(default_factory=list)
    region_tags: list[str] = Field(default_factory=list)
    europass_required: bool = False
    notes: str = ""
    followup_days: int | None = None
    sent_at: datetime | None = None
    last_followup_at: datetime | None = None
    followup_count: int = 0
    replied_at: datetime | None = None
    source: str = "manual"
    external_row_id: str | None = None
    duplicate_override: bool = False
    demo_record: bool = False
    created_at: datetime
    updated_at: datetime

    @field_validator("sent_at", "last_followup_at", "replied_at", "created_at", "updated_at", mode="before")
    @classmethod
    def _normalize_dates(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)


class TargetCreateRequest(CareerOSBaseModel):
    """Payload for creating a new target."""

    track: Track
    organization_name: str = Field(min_length=1)
    role_or_program: str = Field(min_length=1)
    contact_name: str = ""
    contact_email: str = ""
    country: str = ""
    city: str = ""
    job_url: str = ""
    job_description: str = ""
    status: TargetStatus = "Discovered"
    region_tags: list[str] = Field(default_factory=list)
    notes: str = ""
    followup_days: int | None = Field(default=None, ge=1, le=90)
    duplicate_override: bool = False
    demo_record: bool = False


class TargetUpdateRequest(CareerOSBaseModel):
    """Partial update payload for an existing target."""

    organization_name: str | None = None
    role_or_program: str | None = None
    contact_name: str | None = None
    contact_email: str | None = None
    country: str | None = None
    city: str | None = None
    job_url: str | None = None
    job_description: str | None = None
    status: TargetStatus | None = None
    region_tags: list[str] | None = None
    notes: str | None = None
    followup_days: int | None = Field(default=None, ge=1, le=90)
    sent_at: datetime | None = None
    last_followup_at: datetime | None = None
    followup_count: int | None = Field(default=None, ge=0)
    replied_at: datetime | None = None
    duplicate_override: bool | None = None

    @field_validator("sent_at", "last_followup_at", "replied_at", mode="before")
    @classmethod
    def _normalize_dates(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)


class DuplicateCandidateRecord(CareerOSBaseModel):
    """Normalized candidate record fed into Duplicate Radar."""

    source: str
    record_id: str = ""
    organization_name: str = ""
    contact_name: str = ""
    contact_email: str = ""
    job_url: str = ""
    prior_contact_date: datetime | None = None
    status: str = ""
    demo_record: bool = False

    @field_validator("prior_contact_date", mode="before")
    @classmethod
    def _normalize_date(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)


class DuplicateCheckRequest(CareerOSBaseModel):
    """Input payload for Duplicate Radar check."""

    organization_name: str = ""
    contact_email: str = ""
    job_url: str = ""
    exclude_target_id: str | None = None


class DuplicateMatch(CareerOSBaseModel):
    """Individual duplicate detection hit."""

    source: str
    record_id: str = ""
    organization_name: str = ""
    contact_email: str = ""
    job_url: str = ""
    prior_contact_date: datetime | None = None
    status: str = ""
    match_reason: str
    match_type: Literal["EXACT", "FUZZY"]
    confidence: float = Field(ge=0.0, le=1.0)

    @field_validator("prior_contact_date", mode="before")
    @classmethod
    def _normalize_date(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)


class DuplicateCheckResult(CareerOSBaseModel):
    """Result from Duplicate Radar engine."""

    is_duplicate: bool
    match_type: Literal["NONE", "EXACT", "FUZZY"]
    confidence: float = Field(ge=0.0, le=1.0)
    matches: list[DuplicateMatch] = Field(default_factory=list)
    normalized_organization: str = ""
    normalized_url: str = ""
    email_domain: str = ""


class VisaEvaluateRequest(CareerOSBaseModel):
    """Input payload for Visa & Europass filter evaluation."""

    country: str
    job_description: str = ""
    region_tags: list[str] = Field(default_factory=list)


class VisaEvaluateResult(CareerOSBaseModel):
    """Deterministic Visa & Europass filter output."""

    country_input: str
    normalized_country: str
    verdict: VisaVerdict
    is_eligible: bool
    visa_status: Literal["PASS", "BLOCK"]
    resume_guard_status: Literal["PASS", "SKIP"]
    europass_detected: bool
    region_category: Literal[
        "dhaka_embassy_europe",
        "non_dhaka_europe_blocklist",
        "non_europe_target",
        "unknown",
    ]
    reasons: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)


class LintIssue(CareerOSBaseModel):
    """Linter violation with exact character offsets in normalized plain text."""

    rule_code: str
    severity: Literal["error", "warning"] = "error"
    message: str
    start_offset: int = Field(ge=0)
    end_offset: int = Field(ge=0)
    matched_text: str = ""


class ChecklistItemStatus(CareerOSBaseModel):
    """Required attachment checklist item."""

    key: str
    label: str
    checked: bool = False


class LintEvaluateRequest(CareerOSBaseModel):
    """Input payload for Email Craft Linter."""

    track: Track
    subject: str = ""
    body: str
    linkedin_url: str | None = None
    min_words: int | None = Field(default=None, ge=1)
    max_words: int | None = Field(default=None, ge=1)
    checklist: dict[str, bool] = Field(default_factory=dict)


class LintEvaluateResult(CareerOSBaseModel):
    """Deterministic Email Craft Linter result."""

    passed: bool
    word_count: int
    paragraph_count: int
    min_words: int
    max_words: int
    issues: list[LintIssue] = Field(default_factory=list)
    required_attachment_phrase: str
    required_checklist: list[ChecklistItemStatus] = Field(default_factory=list)
    checklist_complete: bool
    clean_plain_text: str


class DraftUpsertRequest(CareerOSBaseModel):
    """Create or update an outreach draft tied to a target."""

    target_id: str
    track: Track
    subject: str = Field(min_length=1)
    body: str = Field(min_length=1)
    checklist: dict[str, bool] = Field(default_factory=dict)
    linkedin_url: str | None = None
    demo_record: bool = False


class DraftRecord(CareerOSBaseModel):
    """Persisted outreach draft with latest lint state."""

    id: str
    target_id: str
    track: Track
    subject: str
    body: str
    checklist: dict[str, bool] = Field(default_factory=dict)
    lint_result: LintEvaluateResult | None = None
    lint_passed: bool = False
    checklist_complete: bool = False
    demo_record: bool = False
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="before")
    @classmethod
    def _normalize_dates(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)


class SendLogRecord(CareerOSBaseModel):
    """Immutable append-only send log entry."""

    id: str
    target_id: str
    draft_id: str | None = None
    track: Track
    organization_name: str
    contact_email: str
    subject: str
    status: Literal["sent", "dry_run", "failed", "blocked"] = "sent"
    source: Literal["local", "gmail_sync"] = "local"
    external_message_id: str | None = None
    sent_at: datetime
    demo_record: bool = False

    @field_validator("sent_at", mode="before")
    @classmethod
    def _normalize_date(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)


class QuotaDailyPoint(CareerOSBaseModel):
    """Daily send volume aggregation bucket."""

    date: str
    count: int = Field(ge=0)


class QuotaStatusResult(CareerOSBaseModel):
    """Rolling 24-hour Gmail quota guard output."""

    rolling_24h_count: int = Field(ge=0)
    hard_cap: int = Field(ge=1)
    warning_threshold: int = Field(ge=1)
    lock_threshold: int = Field(ge=1)
    remaining_to_cap: int = Field(ge=0)
    remaining_to_lock: int = Field(ge=0)
    zone: QuotaZone
    is_locked: bool
    next_slot_frees_at: datetime | None = None
    window_start: datetime
    window_end: datetime
    daily_history: list[QuotaDailyPoint] = Field(default_factory=list)
    dry_run: bool = False

    @field_validator("next_slot_frees_at", "window_start", "window_end", mode="before")
    @classmethod
    def _normalize_dates(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)


class WebhookDispatchRequest(CareerOSBaseModel):
    """Payload to dispatch a validated outreach draft to n8n."""

    target_id: str
    draft_id: str | None = None
    dry_run: bool | None = None
    duplicate_override: bool = False


class WebhookDispatchResult(CareerOSBaseModel):
    """Result from n8n webhook dispatch."""

    dispatched: bool
    dry_run: bool
    status: Literal["sent", "dry_run", "blocked"]
    target_id: str
    draft_id: str
    send_log_id: str | None = None
    webhook_url_configured: bool
    http_status: int | None = None
    message: str
    quota_status: QuotaStatusResult
    dispatched_at: datetime

    @field_validator("dispatched_at", mode="before")
    @classmethod
    def _normalize_date(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)


class FollowUpItem(CareerOSBaseModel):
    """Overdue Sent target requiring follow-up outreach."""

    target_id: str
    track: Track
    organization_name: str
    role_or_program: str
    contact_name: str = ""
    contact_email: str = ""
    status: TargetStatus
    sent_at: datetime
    days_since_sent: int
    threshold_days: int
    overdue_by_days: int
    followup_count: int = 0
    suggested_subject: str
    suggested_body: str

    @field_validator("sent_at", mode="before")
    @classmethod
    def _normalize_date(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)


class InterviewQuestionItem(CareerOSBaseModel):
    """Technical or behavioral STAR interview prep question."""

    id: str
    category: QuestionCategory
    question: str
    star_prompt: str
    answer_notes: str = ""
    practiced: bool = False


class InterviewPrepRecord(CareerOSBaseModel):
    """Persisted interview preparation workspace for an Interview target."""

    id: str
    target_id: str
    organization_name: str = ""
    role_or_program: str = ""
    track: Track = "corporate"
    interview_date: datetime | None = None
    interviewer_name: str = ""
    meeting_link: str = ""
    star_stories: dict[str, str] = Field(default_factory=dict)
    technical_focus_areas: list[str] = Field(default_factory=list)
    question_bank: list[InterviewQuestionItem] = Field(default_factory=list)
    prep_notes: str = ""
    demo_record: bool = False
    created_at: datetime
    updated_at: datetime

    @field_validator("interview_date", "created_at", "updated_at", mode="before")
    @classmethod
    def _normalize_dates(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)


class InterviewPrepUpsertRequest(CareerOSBaseModel):
    """Payload to create or update interview preparation notes and STAR bank."""

    target_id: str
    interview_date: datetime | None = None
    interviewer_name: str = ""
    meeting_link: str = ""
    star_stories: dict[str, str] = Field(default_factory=dict)
    technical_focus_areas: list[str] = Field(default_factory=list)
    question_bank: list[InterviewQuestionItem] | None = None
    prep_notes: str = ""
    demo_record: bool = False

    @field_validator("interview_date", mode="before")
    @classmethod
    def _normalize_date(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)


class WorkspaceSettings(CareerOSBaseModel):
    """Mutable workspace preferences persisted in repository."""

    id: str = "workspace"
    demo_mode: bool = True
    dry_run_mode: bool = True
    profile_linkedin_url: str = "https://www.linkedin.com/in/careeros-engineer"
    linter_min_words: int = Field(default=130, ge=20, le=500)
    linter_max_words: int = Field(default=185, ge=20, le=500)
    corporate_followup_days: int = Field(default=7, ge=1, le=60)
    academic_followup_days: int = Field(default=10, ge=1, le=60)
    quota_hard_cap: int = Field(default=400, ge=1)
    quota_warning_threshold: int = Field(default=301, ge=1)
    quota_lock_threshold: int = Field(default=351, ge=1)
    updated_at: datetime

    @field_validator("updated_at", mode="before")
    @classmethod
    def _normalize_date(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)

    @model_validator(mode="after")
    def _validate_bounds(self) -> "WorkspaceSettings":
        if self.linter_min_words > self.linter_max_words:
            raise ValueError("linter_min_words must be less than or equal to linter_max_words")
        return self


class WorkspaceSettingsUpdate(CareerOSBaseModel):
    """Partial update payload for workspace preferences."""

    demo_mode: bool | None = None
    dry_run_mode: bool | None = None
    profile_linkedin_url: str | None = None
    linter_min_words: int | None = Field(default=None, ge=20, le=500)
    linter_max_words: int | None = Field(default=None, ge=20, le=500)
    corporate_followup_days: int | None = Field(default=None, ge=1, le=60)
    academic_followup_days: int | None = Field(default=None, ge=1, le=60)


class SyncResult(CareerOSBaseModel):
    """Two-way Google Sheets and read-only Gmail sync summary."""

    synced_at: datetime
    dry_run: bool
    sheets_corporate_pulled: int = 0
    sheets_scholarship_pulled: int = 0
    sheets_targets_pushed: int = 0
    gmail_sent_scanned: int = 0
    gmail_drafts_scanned: int = 0
    new_targets_imported: int = 0
    new_send_logs_imported: int = 0
    conflicts_or_warnings: list[str] = Field(default_factory=list)
    details: dict[str, int | str] = Field(default_factory=dict)

    @field_validator("synced_at", mode="before")
    @classmethod
    def _normalize_date(cls, value: datetime | str | None) -> datetime | None:
        return ensure_utc(value)
