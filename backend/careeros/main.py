"""FastAPI application entrypoint and /api/v1/* contract for CareerOS."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query, Response, status
from fastapi.middleware.cors import CORSMiddleware

from careeros.adapters.gmail_adapter import GmailAdapter
from careeros.adapters.n8n_adapter import N8nAdapter
from careeros.adapters.sheets_adapter import SheetsAdapter
from careeros.auth import AuthenticatedUser, get_current_user
from careeros.config import AppConfig
from careeros.engines.duplicate_radar import check_duplicate
from careeros.engines.email_linter import lint_email
from careeros.engines.followup_engine import (
    evaluate_followups,
    generate_default_question_bank,
    generate_default_star_stories,
)
from careeros.engines.quota_guard import evaluate_quota, export_send_logs_csv
from careeros.engines.visa_filter import evaluate_visa
from careeros.models import (
    DraftRecord,
    DraftUpsertRequest,
    DuplicateCandidateRecord,
    DuplicateCheckRequest,
    DuplicateCheckResult,
    FollowUpItem,
    InterviewPrepRecord,
    InterviewPrepUpsertRequest,
    LintEvaluateRequest,
    LintEvaluateResult,
    QuotaStatusResult,
    SendLogRecord,
    SyncResult,
    TargetCreateRequest,
    TargetRecord,
    TargetStatus,
    TargetUpdateRequest,
    Track,
    VisaEvaluateRequest,
    VisaEvaluateResult,
    WebhookDispatchRequest,
    WebhookDispatchResult,
    WorkspaceSettings,
    WorkspaceSettingsUpdate,
    new_id,
    utc_now,
)
from careeros.seed import seed_demo_data
from careeros.storage import SQLiteStorage, StorageRepository, create_storage_repository

HTTP_422: int = (
    status.HTTP_422_UNPROCESSABLE_CONTENT
    if hasattr(status, "HTTP_422_UNPROCESSABLE_CONTENT")
    else 422
)


def _collect_duplicate_candidates(
    repo: StorageRepository,
    sheets: SheetsAdapter,
    gmail: GmailAdapter,
    include_demo: bool,
    dry_run: bool,
) -> list[DuplicateCandidateRecord]:
    candidates: list[DuplicateCandidateRecord] = []

    for target in repo.list_targets(include_demo=include_demo):
        candidates.append(
            DuplicateCandidateRecord(
                source="local_target",
                record_id=target.id,
                organization_name=target.organization_name,
                contact_name=target.contact_name,
                contact_email=target.contact_email,
                job_url=target.job_url,
                prior_contact_date=target.sent_at or target.created_at,
                status=target.status,
                demo_record=target.demo_record,
            )
        )

    for log in repo.list_send_logs(include_demo=include_demo):
        if log.status != "sent":
            continue
        candidates.append(
            DuplicateCandidateRecord(
                source="send_log",
                record_id=log.id,
                organization_name=log.organization_name,
                contact_email=log.contact_email,
                prior_contact_date=log.sent_at,
                status=log.status,
                demo_record=log.demo_record,
            )
        )

    candidates.extend(
        sheets.get_external_contacts(dry_run=dry_run, include_demo=include_demo)
    )
    candidates.extend(
        gmail.get_external_contacts(dry_run=dry_run, include_demo=include_demo)
    )
    return candidates


def _compute_quota_status(
    repo: StorageRepository,
    gmail: GmailAdapter,
    settings: WorkspaceSettings,
    dry_run_override: bool | None = None,
) -> QuotaStatusResult:
    local_logs = repo.list_send_logs(include_demo=settings.demo_mode)
    effective_dry_run = settings.dry_run_mode if dry_run_override is None else dry_run_override

    external_gmail: list[SendLogRecord] = []
    if not effective_dry_run:
        external_gmail, _ = gmail.list_sent_metadata(
            dry_run=False,
            include_demo=settings.demo_mode,
        )

    return evaluate_quota(
        send_logs=local_logs,
        external_gmail_sent=external_gmail,
        hard_cap=settings.quota_hard_cap,
        warning_threshold=settings.quota_warning_threshold,
        lock_threshold=settings.quota_lock_threshold,
        dry_run=effective_dry_run,
    )


def create_app(config: AppConfig | None = None) -> FastAPI:
    """Create and configure a CareerOS FastAPI application instance."""
    resolved_config = config or AppConfig.from_env()
    repo = create_storage_repository(resolved_config)
    initial_settings = repo.get_settings(resolved_config)
    if initial_settings.demo_mode:
        seed_demo_data(repo, resolved_config)

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI) -> AsyncIterator[None]:
        app_instance.state.repo.init_schema()
        yield
        if isinstance(app_instance.state.repo, SQLiteStorage):
            app_instance.state.repo.close()

    app = FastAPI(
        title="CareerOS API",
        version="1.0.0",
        description="Safety-guarded Global Engineering Job & 2027 Scholarship Mission Control",
        lifespan=lifespan,
    )

    app.state.config = resolved_config
    app.state.repo = repo
    app.state.sheets_adapter = SheetsAdapter(resolved_config)
    app.state.gmail_adapter = GmailAdapter(resolved_config)
    app.state.n8n_adapter = N8nAdapter(resolved_config)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_config.cors_origins,
        allow_credentials=("*" not in resolved_config.cors_origins),
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def _settings() -> WorkspaceSettings:
        return app.state.repo.get_settings(app.state.config)

    # ------------------------------------------------------------------
    # Health & Auth Metadata
    # ------------------------------------------------------------------
    @app.get("/health", tags=["system"])
    @app.get("/api/v1/health", tags=["system"])
    def health() -> dict[str, Any]:
        settings = _settings()
        return {
            "status": "ok",
            "storage_backend": app.state.config.storage_backend,
            "demo_mode": settings.demo_mode,
            "dry_run_mode": settings.dry_run_mode,
            "auth_mode": app.state.config.auth_mode,
            "timestamp": utc_now().isoformat(),
        }

    @app.get("/api/v1/me", response_model=AuthenticatedUser, tags=["auth"])
    def get_me(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
        return user

    # ------------------------------------------------------------------
    # Targets Pipeline CRUD
    # ------------------------------------------------------------------
    @app.get("/api/v1/targets", response_model=list[TargetRecord], tags=["targets"])
    def list_targets(
        track: Track | None = None,
        target_status: TargetStatus | None = Query(default=None, alias="status"),
        verdict: str | None = None,
        country: str | None = None,
        tag: str | None = None,
        search: str | None = None,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> list[TargetRecord]:
        settings = _settings()
        records = app.state.repo.list_targets(
            include_demo=settings.demo_mode,
            track=track,
            status=target_status,
        )

        if verdict:
            verdict_norm = verdict.strip().upper()
            records = [r for r in records if r.visa_verdict.upper() == verdict_norm]
        if country:
            country_norm = country.strip().lower()
            records = [r for r in records if country_norm in r.country.lower()]
        if tag:
            tag_norm = tag.strip().lower()
            records = [
                r
                for r in records
                if any(t.lower() == tag_norm for t in r.region_tags)
            ]
        if search:
            q = search.strip().lower()
            records = [
                r
                for r in records
                if q in r.organization_name.lower()
                or q in r.role_or_program.lower()
                or q in r.contact_name.lower()
                or q in r.contact_email.lower()
                or q in r.country.lower()
            ]
        return records

    @app.post(
        "/api/v1/targets",
        response_model=TargetRecord,
        status_code=status.HTTP_201_CREATED,
        tags=["targets"],
    )
    def create_target(
        payload: TargetCreateRequest,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> TargetRecord:
        settings = _settings()
        candidates = _collect_duplicate_candidates(
            repo=app.state.repo,
            sheets=app.state.sheets_adapter,
            gmail=app.state.gmail_adapter,
            include_demo=settings.demo_mode,
            dry_run=settings.dry_run_mode,
        )
        dup_result = check_duplicate(
            DuplicateCheckRequest(
                organization_name=payload.organization_name,
                contact_email=payload.contact_email,
                job_url=payload.job_url,
            ),
            candidates,
        )
        if dup_result.is_duplicate and not payload.duplicate_override:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "message": "Duplicate organization, email, or URL detected across outreach history.",
                    "duplicate": dup_result.model_dump(mode="json"),
                },
            )

        visa_res = evaluate_visa(
            country=payload.country,
            job_description=payload.job_description,
            region_tags=payload.region_tags,
        )
        now = utc_now()
        target = TargetRecord(
            id=new_id("tgt"),
            track=payload.track,
            organization_name=payload.organization_name,
            role_or_program=payload.role_or_program,
            contact_name=payload.contact_name,
            contact_email=payload.contact_email,
            country=visa_res.normalized_country or payload.country,
            city=payload.city,
            job_url=payload.job_url,
            job_description=payload.job_description,
            status=payload.status,
            visa_verdict=visa_res.verdict,
            visa_reasons=visa_res.reasons,
            region_tags=visa_res.tags,
            europass_required=visa_res.europass_detected,
            notes=payload.notes,
            followup_days=payload.followup_days,
            sent_at=now if payload.status == "Sent" else None,
            source="manual",
            duplicate_override=payload.duplicate_override,
            demo_record=payload.demo_record,
            created_at=now,
            updated_at=now,
        )
        return app.state.repo.upsert_target(target)

    @app.get("/api/v1/targets/{target_id}", response_model=TargetRecord, tags=["targets"])
    def get_target(
        target_id: str,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> TargetRecord:
        settings = _settings()
        target = app.state.repo.get_target(target_id, include_demo=settings.demo_mode)
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Target '{target_id}' not found.",
            )
        return target

    @app.patch("/api/v1/targets/{target_id}", response_model=TargetRecord, tags=["targets"])
    def update_target(
        target_id: str,
        payload: TargetUpdateRequest,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> TargetRecord:
        settings = _settings()
        existing = app.state.repo.get_target(target_id, include_demo=settings.demo_mode)
        if existing is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Target '{target_id}' not found.",
            )

        updates = payload.model_dump(exclude_unset=True)
        updated_data = existing.model_dump()
        updated_data.update(updates)

        if any(k in updates for k in ("country", "job_description", "region_tags")):
            visa_res = evaluate_visa(
                country=str(updated_data.get("country", "")),
                job_description=str(updated_data.get("job_description", "")),
                region_tags=list(updated_data.get("region_tags", [])),
            )
            updated_data["country"] = visa_res.normalized_country or updated_data["country"]
            updated_data["visa_verdict"] = visa_res.verdict
            updated_data["visa_reasons"] = visa_res.reasons
            updated_data["region_tags"] = visa_res.tags
            updated_data["europass_required"] = visa_res.europass_detected

        now = utc_now()
        if updates.get("status") == "Sent" and updated_data.get("sent_at") is None:
            updated_data["sent_at"] = now
        if updates.get("status") == "Replied" and updated_data.get("replied_at") is None:
            updated_data["replied_at"] = now
        updated_data["updated_at"] = now

        updated = TargetRecord.model_validate(updated_data)
        return app.state.repo.upsert_target(updated)

    @app.delete("/api/v1/targets/{target_id}", tags=["targets"])
    def delete_target(
        target_id: str,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        settings = _settings()
        existing = app.state.repo.get_target(target_id, include_demo=settings.demo_mode)
        if existing is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Target '{target_id}' not found.",
            )
        app.state.repo.delete_target(target_id)
        return {"deleted": True, "id": target_id}

    # ------------------------------------------------------------------
    # Deterministic Engines Endpoints
    # ------------------------------------------------------------------
    @app.post(
        "/api/v1/duplicates/check",
        response_model=DuplicateCheckResult,
        tags=["engines"],
    )
    @app.post(
        "/api/v1/duplicate-check",
        response_model=DuplicateCheckResult,
        include_in_schema=False,
    )
    def run_duplicate_check(
        payload: DuplicateCheckRequest,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> DuplicateCheckResult:
        settings = _settings()
        candidates = _collect_duplicate_candidates(
            repo=app.state.repo,
            sheets=app.state.sheets_adapter,
            gmail=app.state.gmail_adapter,
            include_demo=settings.demo_mode,
            dry_run=settings.dry_run_mode,
        )
        return check_duplicate(payload, candidates)

    @app.post(
        "/api/v1/visa/evaluate",
        response_model=VisaEvaluateResult,
        tags=["engines"],
    )
    def run_visa_evaluate(
        payload: VisaEvaluateRequest,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> VisaEvaluateResult:
        return evaluate_visa(
            country=payload.country,
            job_description=payload.job_description,
            region_tags=payload.region_tags,
        )

    @app.post(
        "/api/v1/linter/evaluate",
        response_model=LintEvaluateResult,
        tags=["engines"],
    )
    def run_linter_evaluate(
        payload: LintEvaluateRequest,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> LintEvaluateResult:
        settings = _settings()
        min_words = payload.min_words if payload.min_words is not None else settings.linter_min_words
        max_words = payload.max_words if payload.max_words is not None else settings.linter_max_words
        if min_words > max_words:
            raise HTTPException(
                status_code=HTTP_422,
                detail="min_words must be less than or equal to max_words.",
            )
        linkedin = payload.linkedin_url or settings.profile_linkedin_url
        return lint_email(
            track=payload.track,
            body=payload.body,
            linkedin_url=linkedin,
            min_words=min_words,
            max_words=max_words,
            checklist=payload.checklist,
        )

    # ------------------------------------------------------------------
    # Drafts Workspace
    # ------------------------------------------------------------------
    @app.get("/api/v1/drafts", response_model=list[DraftRecord], tags=["drafts"])
    def list_drafts(
        target_id: str | None = None,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> list[DraftRecord]:
        settings = _settings()
        return app.state.repo.list_drafts(
            include_demo=settings.demo_mode,
            target_id=target_id,
        )

    @app.get("/api/v1/drafts/{draft_id}", response_model=DraftRecord, tags=["drafts"])
    def get_draft(
        draft_id: str,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> DraftRecord:
        settings = _settings()
        draft = app.state.repo.get_draft(draft_id, include_demo=settings.demo_mode)
        if draft is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Draft '{draft_id}' not found.",
            )
        return draft

    @app.get(
        "/api/v1/targets/{target_id}/draft",
        response_model=DraftRecord,
        tags=["drafts"],
    )
    def get_target_draft(
        target_id: str,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> DraftRecord:
        settings = _settings()
        draft = app.state.repo.get_draft_by_target(
            target_id, include_demo=settings.demo_mode
        )
        if draft is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"No draft found for target '{target_id}'.",
            )
        return draft

    @app.put("/api/v1/drafts", response_model=DraftRecord, tags=["drafts"])
    @app.post("/api/v1/drafts", response_model=DraftRecord, tags=["drafts"])
    @app.put("/api/v1/drafts/{target_id}", response_model=DraftRecord, tags=["drafts"])
    def upsert_draft(
        payload: DraftUpsertRequest,
        target_id: str | None = None,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> DraftRecord:
        effective_target_id = target_id or payload.target_id
        settings = _settings()
        target = app.state.repo.get_target(
            effective_target_id, include_demo=settings.demo_mode
        )
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Target '{effective_target_id}' not found.",
            )

        linkedin = payload.linkedin_url or settings.profile_linkedin_url
        lint_res = lint_email(
            track=payload.track,
            body=payload.body,
            linkedin_url=linkedin,
            min_words=settings.linter_min_words,
            max_words=settings.linter_max_words,
            checklist=payload.checklist,
        )

        existing = app.state.repo.get_draft_by_target(
            effective_target_id, include_demo=settings.demo_mode
        )
        now = utc_now()
        draft = DraftRecord(
            id=existing.id if existing is not None else new_id("drf"),
            target_id=effective_target_id,
            track=payload.track,
            subject=payload.subject,
            body=payload.body,
            checklist=payload.checklist,
            lint_result=lint_res,
            lint_passed=lint_res.passed,
            checklist_complete=lint_res.checklist_complete,
            demo_record=payload.demo_record or target.demo_record,
            created_at=existing.created_at if existing is not None else now,
            updated_at=now,
        )
        saved = app.state.repo.upsert_draft(draft)

        if target.status in {"Discovered", "Filtered"} and target.visa_verdict == "PASS":
            app.state.repo.upsert_target(
                target.model_copy(update={"status": "Drafted", "updated_at": now})
            )

        return saved

    # ------------------------------------------------------------------
    # Quota Guard & Append-Only Send Logs
    # ------------------------------------------------------------------
    @app.get("/api/v1/quota", response_model=QuotaStatusResult, tags=["quota"])
    @app.get(
        "/api/v1/quota/status",
        response_model=QuotaStatusResult,
        include_in_schema=False,
    )
    def get_quota_status(
        dry_run: bool | None = None,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> QuotaStatusResult:
        settings = _settings()
        return _compute_quota_status(
            repo=app.state.repo,
            gmail=app.state.gmail_adapter,
            settings=settings,
            dry_run_override=dry_run,
        )

    @app.get("/api/v1/quota/export", tags=["quota"])
    @app.get("/api/v1/quota/export.csv", include_in_schema=False)
    @app.get("/api/v1/send-logs/export", include_in_schema=False)
    def export_quota_csv(
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> Response:
        settings = _settings()
        logs = app.state.repo.list_send_logs(include_demo=settings.demo_mode)
        csv_body = export_send_logs_csv(logs)
        return Response(
            content=csv_body,
            media_type="text/csv",
            headers={
                "Content-Disposition": 'attachment; filename="careeros_send_logs.csv"'
            },
        )

    @app.get("/api/v1/send-logs", response_model=list[SendLogRecord], tags=["quota"])
    @app.get("/api/v1/quota/logs", response_model=list[SendLogRecord], include_in_schema=False)
    def list_send_logs(
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> list[SendLogRecord]:
        settings = _settings()
        return app.state.repo.list_send_logs(include_demo=settings.demo_mode)

    # ------------------------------------------------------------------
    # Safety-Gated n8n Webhook Dispatch
    # ------------------------------------------------------------------
    @app.post(
        "/api/v1/webhooks/n8n/dispatch",
        response_model=WebhookDispatchResult,
        tags=["dispatch"],
    )
    def dispatch_to_n8n(
        payload: WebhookDispatchRequest,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> WebhookDispatchResult:
        settings = _settings()
        target = app.state.repo.get_target(
            payload.target_id, include_demo=settings.demo_mode
        )
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Target '{payload.target_id}' not found.",
            )

        if payload.draft_id:
            draft = app.state.repo.get_draft(
                payload.draft_id, include_demo=settings.demo_mode
            )
        else:
            draft = app.state.repo.get_draft_by_target(
                target.id, include_demo=settings.demo_mode
            )
        if draft is None or draft.target_id != target.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Valid draft for target '{target.id}' not found.",
            )

        effective_dry_run = (
            payload.dry_run if payload.dry_run is not None else settings.dry_run_mode
        )

        # Gate 1: Rolling 24-hour Quota Hard Lock (>= 351 -> HTTP 423 Locked)
        quota_before = _compute_quota_status(
            repo=app.state.repo,
            gmail=app.state.gmail_adapter,
            settings=settings,
            dry_run_override=effective_dry_run,
        )
        if quota_before.is_locked:
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail={
                    "message": (
                        f"24-hour Gmail Quota Guard Hard Lock active "
                        f"({quota_before.rolling_24h_count}/{quota_before.hard_cap}). "
                        f"Next slot frees at {quota_before.next_slot_frees_at.isoformat() if quota_before.next_slot_frees_at else 'N/A'}."
                    ),
                    "quota_status": quota_before.model_dump(mode="json"),
                },
            )

        # Gate 2: Visa & Europass Filter
        visa_res = evaluate_visa(
            country=target.country,
            job_description=target.job_description,
            region_tags=target.region_tags,
        )
        if not visa_res.is_eligible:
            raise HTTPException(
                status_code=HTTP_422,
                detail={
                    "message": "Target blocked by Visa Eligibility / Europass Guard.",
                    "verdict": visa_res.verdict,
                    "reasons": visa_res.reasons,
                },
            )

        # Gate 3: Email Craft Linter + Attachment Checklist
        lint_res = lint_email(
            track=draft.track,
            body=draft.body,
            linkedin_url=settings.profile_linkedin_url,
            min_words=settings.linter_min_words,
            max_words=settings.linter_max_words,
            checklist=draft.checklist,
        )
        if not lint_res.passed or not lint_res.checklist_complete:
            raise HTTPException(
                status_code=HTTP_422,
                detail={
                    "message": "Draft failed Email Craft Linter or attachment checklist.",
                    "lint_passed": lint_res.passed,
                    "checklist_complete": lint_res.checklist_complete,
                    "issues": [issue.model_dump(mode="json") for issue in lint_res.issues],
                    "required_checklist": [
                        item.model_dump(mode="json") for item in lint_res.required_checklist
                    ],
                },
            )

        # Gate 4: Duplicate Radar against prior sends / external history
        candidates = _collect_duplicate_candidates(
            repo=app.state.repo,
            sheets=app.state.sheets_adapter,
            gmail=app.state.gmail_adapter,
            include_demo=settings.demo_mode,
            dry_run=effective_dry_run,
        )
        dup_res = check_duplicate(
            DuplicateCheckRequest(
                organization_name=target.organization_name,
                contact_email=target.contact_email,
                job_url=target.job_url,
                exclude_target_id=target.id,
            ),
            candidates,
        )
        if dup_res.is_duplicate and not payload.duplicate_override and not target.duplicate_override:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "message": "Duplicate prior contact detected; pass duplicate_override=true to override.",
                    "duplicate": dup_res.model_dump(mode="json"),
                },
            )

        # Gate 5: Outbound n8n Dispatch + Append-Only Send Log
        transport = app.state.n8n_adapter.dispatch(
            target=target,
            draft=draft,
            dry_run=effective_dry_run,
        )
        if not transport.ok:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=transport.message,
            )

        now = utc_now()
        log_status = "dry_run" if effective_dry_run else "sent"
        send_log = SendLogRecord(
            id=new_id("log"),
            target_id=target.id,
            draft_id=draft.id,
            track=target.track,
            organization_name=target.organization_name,
            contact_email=target.contact_email,
            subject=draft.subject,
            status=log_status,  # type: ignore[arg-type]
            source="local",
            external_message_id=None,
            sent_at=now,
            demo_record=target.demo_record,
        )
        app.state.repo.append_send_log(send_log)

        if not effective_dry_run:
            app.state.repo.upsert_target(
                target.model_copy(
                    update={
                        "status": "Sent",
                        "sent_at": now,
                        "updated_at": now,
                    }
                )
            )

        quota_after = _compute_quota_status(
            repo=app.state.repo,
            gmail=app.state.gmail_adapter,
            settings=settings,
            dry_run_override=effective_dry_run,
        )

        return WebhookDispatchResult(
            dispatched=True,
            dry_run=effective_dry_run,
            status=log_status,  # type: ignore[arg-type]
            target_id=target.id,
            draft_id=draft.id,
            send_log_id=send_log.id,
            webhook_url_configured=transport.webhook_url_configured,
            http_status=transport.http_status,
            message=transport.message,
            quota_status=quota_after,
            dispatched_at=now,
        )

    # ------------------------------------------------------------------
    # Follow-Up Queue & Interview STAR Prep
    # ------------------------------------------------------------------
    @app.get("/api/v1/followups", response_model=list[FollowUpItem], tags=["followups"])
    @app.get(
        "/api/v1/followups/due",
        response_model=list[FollowUpItem],
        include_in_schema=False,
    )
    def list_followups(
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> list[FollowUpItem]:
        settings = _settings()
        targets = app.state.repo.list_targets(include_demo=settings.demo_mode)
        return evaluate_followups(
            targets=targets,
            corporate_followup_days=settings.corporate_followup_days,
            academic_followup_days=settings.academic_followup_days,
        )

    @app.post(
        "/api/v1/followups/{target_id}/mark-sent",
        response_model=TargetRecord,
        tags=["followups"],
    )
    def mark_followup_sent(
        target_id: str,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> TargetRecord:
        settings = _settings()
        target = app.state.repo.get_target(target_id, include_demo=settings.demo_mode)
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Target '{target_id}' not found.",
            )
        now = utc_now()
        updated = target.model_copy(
            update={
                "status": "Sent",
                "last_followup_at": now,
                "followup_count": target.followup_count + 1,
                "updated_at": now,
            }
        )
        return app.state.repo.upsert_target(updated)

    @app.get(
        "/api/v1/interviews",
        response_model=list[InterviewPrepRecord],
        tags=["interviews"],
    )
    def list_interviews(
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> list[InterviewPrepRecord]:
        settings = _settings()
        persisted = app.state.repo.list_interview_preps(include_demo=settings.demo_mode)
        by_target = {prep.target_id: prep for prep in persisted}

        interview_targets = app.state.repo.list_targets(
            include_demo=settings.demo_mode,
            status="Interview",
        )
        for target in interview_targets:
            if target.id not in by_target:
                now = utc_now()
                by_target[target.id] = InterviewPrepRecord(
                    id=new_id("prep"),
                    target_id=target.id,
                    organization_name=target.organization_name,
                    role_or_program=target.role_or_program,
                    track=target.track,
                    star_stories=generate_default_star_stories(
                        track=target.track,
                        role_or_program=target.role_or_program,
                        organization_name=target.organization_name,
                    ),
                    technical_focus_areas=[
                        "Industrial QC",
                        "Foundry / Machining",
                        "Process Development",
                        "Thermal / Mechanical Thesis",
                    ],
                    question_bank=generate_default_question_bank(
                        track=target.track,
                        role_or_program=target.role_or_program,
                        organization_name=target.organization_name,
                    ),
                    demo_record=target.demo_record,
                    created_at=now,
                    updated_at=now,
                )

        result = list(by_target.values())
        result.sort(key=lambda item: item.updated_at, reverse=True)
        return result

    @app.get(
        "/api/v1/interviews/{target_id}",
        response_model=InterviewPrepRecord,
        tags=["interviews"],
    )
    def get_interview_prep(
        target_id: str,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> InterviewPrepRecord:
        settings = _settings()
        target = app.state.repo.get_target(target_id, include_demo=settings.demo_mode)
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Target '{target_id}' not found.",
            )
        existing = app.state.repo.get_interview_prep(
            target_id, include_demo=settings.demo_mode
        )
        if existing is not None:
            return existing

        now = utc_now()
        return InterviewPrepRecord(
            id=new_id("prep"),
            target_id=target.id,
            organization_name=target.organization_name,
            role_or_program=target.role_or_program,
            track=target.track,
            star_stories=generate_default_star_stories(
                track=target.track,
                role_or_program=target.role_or_program,
                organization_name=target.organization_name,
            ),
            technical_focus_areas=[
                "Industrial QC",
                "Foundry / Machining",
                "Process Development",
                "Thermal / Mechanical Thesis",
            ],
            question_bank=generate_default_question_bank(
                track=target.track,
                role_or_program=target.role_or_program,
                organization_name=target.organization_name,
            ),
            demo_record=target.demo_record,
            created_at=now,
            updated_at=now,
        )

    @app.put(
        "/api/v1/interviews",
        response_model=InterviewPrepRecord,
        tags=["interviews"],
    )
    @app.post(
        "/api/v1/interviews",
        response_model=InterviewPrepRecord,
        tags=["interviews"],
    )
    @app.put(
        "/api/v1/interviews/{target_id}",
        response_model=InterviewPrepRecord,
        tags=["interviews"],
    )
    def upsert_interview_prep(
        payload: InterviewPrepUpsertRequest,
        target_id: str | None = None,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> InterviewPrepRecord:
        effective_target_id = target_id or payload.target_id
        settings = _settings()
        target = app.state.repo.get_target(
            effective_target_id, include_demo=settings.demo_mode
        )
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Target '{effective_target_id}' not found.",
            )

        existing = app.state.repo.get_interview_prep(
            target_id=effective_target_id, include_demo=settings.demo_mode
        )
        now = utc_now()

        question_bank = (
            payload.question_bank
            if payload.question_bank is not None
            else (
                existing.question_bank
                if existing is not None
                else generate_default_question_bank(
                    track=target.track,
                    role_or_program=target.role_or_program,
                    organization_name=target.organization_name,
                )
            )
        )
        star_stories = (
            payload.star_stories
            if payload.star_stories
            else (
                existing.star_stories
                if existing is not None
                else generate_default_star_stories(
                    track=target.track,
                    role_or_program=target.role_or_program,
                    organization_name=target.organization_name,
                )
            )
        )
        focus_areas = (
            payload.technical_focus_areas
            if payload.technical_focus_areas
            else (
                existing.technical_focus_areas
                if existing is not None
                else [
                    "Industrial QC",
                    "Foundry / Machining",
                    "Process Development",
                    "Thermal / Mechanical Thesis",
                ]
            )
        )

        record = InterviewPrepRecord(
            id=existing.id if existing is not None else new_id("prep"),
            target_id=target.id,
            organization_name=target.organization_name,
            role_or_program=target.role_or_program,
            track=target.track,
            interview_date=payload.interview_date,
            interviewer_name=payload.interviewer_name,
            meeting_link=payload.meeting_link,
            star_stories=star_stories,
            technical_focus_areas=focus_areas,
            question_bank=question_bank,
            prep_notes=payload.prep_notes,
            demo_record=payload.demo_record or target.demo_record,
            created_at=existing.created_at if existing is not None else now,
            updated_at=now,
        )
        return app.state.repo.upsert_interview_prep(record)

    # ------------------------------------------------------------------
    # Workspace Settings & Two-Way Sync
    # ------------------------------------------------------------------
    @app.get("/api/v1/settings", response_model=WorkspaceSettings, tags=["settings"])
    def get_settings(
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> WorkspaceSettings:
        return _settings()

    @app.patch("/api/v1/settings", response_model=WorkspaceSettings, tags=["settings"])
    @app.put("/api/v1/settings", response_model=WorkspaceSettings, tags=["settings"])
    def update_settings(
        payload: WorkspaceSettingsUpdate,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> WorkspaceSettings:
        current = _settings()
        merged = current.model_dump()
        updates = payload.model_dump(exclude_unset=True)
        merged.update(updates)
        merged["updated_at"] = utc_now()

        try:
            updated = WorkspaceSettings.model_validate(merged)
        except Exception as exc:
            raise HTTPException(
                status_code=HTTP_422,
                detail=str(exc),
            ) from exc

        saved = app.state.repo.save_settings(updated)
        if saved.demo_mode and not current.demo_mode:
            seed_demo_data(app.state.repo, app.state.config)
        return saved

    @app.post("/api/v1/sync", response_model=SyncResult, tags=["sync"])
    @app.post("/api/v1/sync/sheets", response_model=SyncResult, include_in_schema=False)
    @app.post("/api/v1/sync/gmail", response_model=SyncResult, include_in_schema=False)
    def run_sync(
        dry_run: bool | None = None,
        _user: AuthenticatedUser = Depends(get_current_user),
    ) -> SyncResult:
        settings = _settings()
        effective_dry_run = settings.dry_run_mode if dry_run is None else dry_run

        rows, sheet_warnings = app.state.sheets_adapter.pull_rows(
            dry_run=effective_dry_run,
            include_demo=settings.demo_mode,
        )
        corp_pulled = sum(1 for r in rows if r.track == "corporate")
        schol_pulled = sum(1 for r in rows if r.track == "scholarship")

        existing_targets = app.state.repo.list_targets(include_demo=True)
        local_candidates = [
            DuplicateCandidateRecord(
                source="local_target",
                record_id=t.id,
                organization_name=t.organization_name,
                contact_email=t.contact_email,
                job_url=t.job_url,
                prior_contact_date=t.sent_at or t.created_at,
                status=t.status,
                demo_record=t.demo_record,
            )
            for t in existing_targets
        ]

        new_targets_imported = 0
        now = utc_now()
        for row in rows:
            dup = check_duplicate(
                DuplicateCheckRequest(
                    organization_name=row.organization_name,
                    contact_email=row.contact_email,
                    job_url=row.job_url,
                ),
                local_candidates,
            )
            if dup.is_duplicate:
                continue

            visa_res = evaluate_visa(
                country=row.country,
                job_description=row.job_description,
            )
            imported = TargetRecord(
                id=new_id("tgt"),
                track=row.track,
                organization_name=row.organization_name,
                role_or_program=row.role_or_program,
                contact_name=row.contact_name,
                contact_email=row.contact_email,
                country=visa_res.normalized_country or row.country,
                city=row.city,
                job_url=row.job_url,
                job_description=row.job_description,
                status=row.status,
                visa_verdict=visa_res.verdict,
                visa_reasons=visa_res.reasons,
                region_tags=visa_res.tags,
                europass_required=visa_res.europass_detected,
                notes=row.notes,
                sent_at=row.prior_contact_date if row.status == "Sent" else None,
                source=f"sheets_{row.track}",
                external_row_id=row.external_row_id,
                demo_record=row.demo_record,
                created_at=now,
                updated_at=now,
            )
            app.state.repo.upsert_target(imported)
            local_candidates.append(
                DuplicateCandidateRecord(
                    source="local_target",
                    record_id=imported.id,
                    organization_name=imported.organization_name,
                    contact_email=imported.contact_email,
                    job_url=imported.job_url,
                    prior_contact_date=imported.sent_at or imported.created_at,
                    status=imported.status,
                    demo_record=imported.demo_record,
                )
            )
            new_targets_imported += 1

        all_targets_for_push = app.state.repo.list_targets(include_demo=settings.demo_mode)
        pushed_count, push_warnings = app.state.sheets_adapter.push_targets(
            all_targets_for_push,
            dry_run=effective_dry_run,
        )

        gmail_sent, gmail_sent_warnings = app.state.gmail_adapter.list_sent_metadata(
            dry_run=effective_dry_run,
            include_demo=settings.demo_mode,
        )
        gmail_drafts, gmail_draft_warnings = app.state.gmail_adapter.list_draft_metadata(
            dry_run=effective_dry_run,
            include_demo=settings.demo_mode,
        )

        existing_logs = app.state.repo.list_send_logs(include_demo=True)
        existing_ext_ids = {
            log.external_message_id
            for log in existing_logs
            if log.external_message_id
        }
        new_send_logs_imported = 0
        for g_log in gmail_sent:
            if app.state.repo.get_send_log(g_log.id) is not None:
                continue
            if g_log.external_message_id and g_log.external_message_id in existing_ext_ids:
                continue
            app.state.repo.append_send_log(g_log)
            if g_log.external_message_id:
                existing_ext_ids.add(g_log.external_message_id)
            new_send_logs_imported += 1

        warnings = [
            *sheet_warnings,
            *push_warnings,
            *gmail_sent_warnings,
            *gmail_draft_warnings,
        ]
        result = SyncResult(
            synced_at=now,
            dry_run=effective_dry_run,
            sheets_corporate_pulled=corp_pulled,
            sheets_scholarship_pulled=schol_pulled,
            sheets_targets_pushed=pushed_count,
            gmail_sent_scanned=len(gmail_sent),
            gmail_drafts_scanned=len(gmail_drafts),
            new_targets_imported=new_targets_imported,
            new_send_logs_imported=new_send_logs_imported,
            conflicts_or_warnings=warnings,
            details={
                "storage_backend": app.state.config.storage_backend,
                "demo_mode": str(settings.demo_mode).lower(),
            },
        )
        app.state.repo.append_sync_event(new_id("sync"), result)
        return result

    return app


app = create_app()
