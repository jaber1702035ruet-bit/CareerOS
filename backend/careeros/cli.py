"""Standalone CLI runner for CareerOS deterministic rule engines and --dry-run sync."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from careeros.adapters.gmail_adapter import GmailAdapter
from careeros.adapters.sheets_adapter import SheetsAdapter
from careeros.config import AppConfig
from careeros.engines.duplicate_radar import check_duplicate
from careeros.engines.email_linter import lint_email
from careeros.engines.quota_guard import evaluate_quota
from careeros.engines.visa_filter import evaluate_visa
from careeros.models import (
    DuplicateCandidateRecord,
    DuplicateCheckRequest,
    SyncResult,
    TargetRecord,
    new_id,
    utc_now,
)
from careeros.seed import seed_demo_data
from careeros.storage import SQLiteStorage, StorageRepository, create_storage_repository


def _open_repo(config: AppConfig) -> StorageRepository:
    repo = create_storage_repository(config)
    settings = repo.get_settings(config)
    if settings.demo_mode:
        seed_demo_data(repo, config)
    return repo


def _close_repo(repo: StorageRepository) -> None:
    if isinstance(repo, SQLiteStorage):
        repo.close()


def _cmd_quota_status(args: argparse.Namespace, config: AppConfig) -> int:
    repo = _open_repo(config)
    try:
        settings = repo.get_settings(config)
        effective_dry_run = bool(args.dry_run or settings.dry_run_mode)
        logs = repo.list_send_logs(include_demo=settings.demo_mode)

        external_gmail = []
        if not effective_dry_run:
            gmail = GmailAdapter(config)
            external_gmail, _ = gmail.list_sent_metadata(
                dry_run=False, include_demo=settings.demo_mode
            )

        status_result = evaluate_quota(
            send_logs=logs,
            external_gmail_sent=external_gmail,
            hard_cap=settings.quota_hard_cap,
            warning_threshold=settings.quota_warning_threshold,
            lock_threshold=settings.quota_lock_threshold,
            dry_run=effective_dry_run,
        )

        if args.json:
            print(status_result.model_dump_json(indent=2))
        else:
            mode_label = "DRY-RUN" if effective_dry_run else "LIVE"
            print(f"CareerOS 24h Quota Guard [{mode_label}]")
            print(
                f"  Zone:          {status_result.zone} "
                f"(locked={status_result.is_locked})"
            )
            print(
                f"  Rolling 24h:   {status_result.rolling_24h_count} / "
                f"{status_result.hard_cap} "
                f"(warning={status_result.warning_threshold}, "
                f"lock={status_result.lock_threshold})"
            )
            print(f"  Remaining Cap: {status_result.remaining_to_cap}")
            if status_result.next_slot_frees_at is not None:
                print(
                    f"  Next Slot:     {status_result.next_slot_frees_at.isoformat()}"
                )
        return 0
    finally:
        _close_repo(repo)


def _cmd_check_visa(args: argparse.Namespace) -> int:
    result = evaluate_visa(
        country=args.country,
        job_description=args.jd or "",
        region_tags=args.tag or [],
    )
    if args.json:
        print(result.model_dump_json(indent=2))
    else:
        print(f"Visa & Europass Verdict: {result.verdict}")
        print(f"  Normalized Country: {result.normalized_country or '(unknown)'}")
        print(f"  Region Category:    {result.region_category}")
        print(f"  Eligible:           {result.is_eligible}")
        if result.tags:
            print(f"  Tags:               {', '.join(result.tags)}")
        if result.reasons:
            print("  Reasons:")
            for reason in result.reasons:
                print(f"    - {reason}")
    return 0


def _cmd_lint_email(args: argparse.Namespace, config: AppConfig) -> int:
    if args.file:
        body = Path(args.file).read_text(encoding="utf-8")
    elif args.text is not None:
        body = args.text
    else:
        print("Error: supply --file PATH or --text BODY.", file=sys.stderr)
        return 2

    linkedin = args.linkedin_url or config.profile_linkedin_url
    min_words = args.min_words if args.min_words is not None else config.linter_min_words
    max_words = args.max_words if args.max_words is not None else config.linter_max_words

    result = lint_email(
        track=args.track,
        body=body,
        linkedin_url=linkedin,
        min_words=min_words,
        max_words=max_words,
    )
    if args.json:
        print(result.model_dump_json(indent=2))
    else:
        status_label = "PASS" if result.passed else "FAIL"
        print(f"Email Craft Linter [{args.track}]: {status_label}")
        print(
            f"  Words:      {result.word_count} (allowed {result.min_words}-{result.max_words})"
        )
        print(f"  Paragraphs: {result.paragraph_count} (required 3)")
        print(f"  Attachment: {result.required_attachment_phrase}")
        if result.issues:
            print("  Issues:")
            for issue in result.issues:
                span = f"[{issue.start_offset}:{issue.end_offset}]"
                print(f"    - {issue.rule_code} {span}: {issue.message}")
    return 0 if result.passed else 1


def _cmd_check_duplicate(args: argparse.Namespace, config: AppConfig) -> int:
    repo = _open_repo(config)
    try:
        settings = repo.get_settings(config)
        effective_dry_run = bool(args.dry_run or settings.dry_run_mode)

        candidates: list[DuplicateCandidateRecord] = [
            DuplicateCandidateRecord(
                source="local_target",
                record_id=t.id,
                organization_name=t.organization_name,
                contact_name=t.contact_name,
                contact_email=t.contact_email,
                job_url=t.job_url,
                prior_contact_date=t.sent_at or t.created_at,
                status=t.status,
                demo_record=t.demo_record,
            )
            for t in repo.list_targets(include_demo=settings.demo_mode)
        ]
        for log in repo.list_send_logs(include_demo=settings.demo_mode):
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

        sheets = SheetsAdapter(config)
        gmail = GmailAdapter(config)
        candidates.extend(
            sheets.get_external_contacts(
                dry_run=effective_dry_run, include_demo=settings.demo_mode
            )
        )
        candidates.extend(
            gmail.get_external_contacts(
                dry_run=effective_dry_run, include_demo=settings.demo_mode
            )
        )

        result = check_duplicate(
            DuplicateCheckRequest(
                organization_name=args.org or "",
                contact_email=args.email or "",
                job_url=args.url or "",
            ),
            candidates,
        )
        if args.json:
            print(result.model_dump_json(indent=2))
        else:
            print(
                f"Duplicate Radar: is_duplicate={result.is_duplicate} "
                f"({result.match_type}, confidence={result.confidence:.2f})"
            )
            for match in result.matches:
                print(
                    f"  - [{match.source}] {match.organization_name} "
                    f"<{match.contact_email}> | {match.match_reason}"
                )
        return 0
    finally:
        _close_repo(repo)


def _cmd_sync(args: argparse.Namespace, config: AppConfig) -> int:
    repo = _open_repo(config)
    try:
        settings = repo.get_settings(config)
        effective_dry_run = bool(args.dry_run or settings.dry_run_mode)

        sheets = SheetsAdapter(config)
        gmail = GmailAdapter(config)

        rows, sheet_warnings = sheets.pull_rows(
            dry_run=effective_dry_run, include_demo=settings.demo_mode
        )
        existing = repo.list_targets(include_demo=True)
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
            for t in existing
        ]

        now = utc_now()
        imported = 0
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
            visa_res = evaluate_visa(country=row.country, job_description=row.job_description)
            target = TargetRecord(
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
            repo.upsert_target(target)
            local_candidates.append(
                DuplicateCandidateRecord(
                    source="local_target",
                    record_id=target.id,
                    organization_name=target.organization_name,
                    contact_email=target.contact_email,
                    job_url=target.job_url,
                    prior_contact_date=target.sent_at or target.created_at,
                    status=target.status,
                    demo_record=target.demo_record,
                )
            )
            imported += 1

        pushed, push_warnings = sheets.push_targets(
            repo.list_targets(include_demo=settings.demo_mode),
            dry_run=effective_dry_run,
        )
        gmail_sent, sent_warnings = gmail.list_sent_metadata(
            dry_run=effective_dry_run, include_demo=settings.demo_mode
        )
        gmail_drafts, draft_warnings = gmail.list_draft_metadata(
            dry_run=effective_dry_run, include_demo=settings.demo_mode
        )

        existing_logs = repo.list_send_logs(include_demo=True)
        known_ext = {
            log.external_message_id
            for log in existing_logs
            if log.external_message_id
        }
        logs_imported = 0
        for g_log in gmail_sent:
            if repo.get_send_log(g_log.id) is not None:
                continue
            if g_log.external_message_id and g_log.external_message_id in known_ext:
                continue
            repo.append_send_log(g_log)
            if g_log.external_message_id:
                known_ext.add(g_log.external_message_id)
            logs_imported += 1

        sync_res = SyncResult(
            synced_at=now,
            dry_run=effective_dry_run,
            sheets_corporate_pulled=sum(1 for r in rows if r.track == "corporate"),
            sheets_scholarship_pulled=sum(1 for r in rows if r.track == "scholarship"),
            sheets_targets_pushed=pushed,
            gmail_sent_scanned=len(gmail_sent),
            gmail_drafts_scanned=len(gmail_drafts),
            new_targets_imported=imported,
            new_send_logs_imported=logs_imported,
            conflicts_or_warnings=[
                *sheet_warnings,
                *push_warnings,
                *sent_warnings,
                *draft_warnings,
            ],
            details={"mode": "dry-run" if effective_dry_run else "live"},
        )
        repo.append_sync_event(new_id("sync"), sync_res)

        if args.json:
            print(sync_res.model_dump_json(indent=2))
        else:
            mode_label = "DRY-RUN" if effective_dry_run else "LIVE"
            print(f"CareerOS Sync [{mode_label}]")
            print(
                f"  Sheets pulled: corporate={sync_res.sheets_corporate_pulled}, "
                f"scholarship={sync_res.sheets_scholarship_pulled}"
            )
            print(f"  Sheets pushed: {sync_res.sheets_targets_pushed}")
            print(
                f"  Gmail scanned: sent={sync_res.gmail_sent_scanned}, "
                f"drafts={sync_res.gmail_drafts_scanned}"
            )
            print(
                f"  Imported:      targets={sync_res.new_targets_imported}, "
                f"send_logs={sync_res.new_send_logs_imported}"
            )
            if sync_res.conflicts_or_warnings:
                print("  Warnings:")
                for w in sync_res.conflicts_or_warnings:
                    print(f"    - {w}")
        return 0
    finally:
        _close_repo(repo)


def build_parser() -> argparse.ArgumentParser:
    """Construct CareerOS CLI argument parser."""
    parser = argparse.ArgumentParser(
        prog="careeros",
        description="CareerOS deterministic rules engine & sync CLI",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_quota = sub.add_parser("quota-status", help="Inspect 24-hour Gmail Quota Guard status")
    p_quota.add_argument("--dry-run", action="store_true", help="Simulate without live API calls")
    p_quota.add_argument("--json", action="store_true", help="Output JSON")

    p_visa = sub.add_parser("check-visa", help="Evaluate Dhaka-embassy visa & Europass guard")
    p_visa.add_argument("--country", required=True, help="Target country or city, country")
    p_visa.add_argument("--jd", default="", help="Job or program description text")
    p_visa.add_argument("--tag", action="append", default=[], help="Optional filter tag")
    p_visa.add_argument("--json", action="store_true", help="Output JSON")

    p_lint = sub.add_parser("lint-email", help="Run Email Craft Linter against a draft")
    p_lint.add_argument(
        "--track",
        required=True,
        choices=["corporate", "scholarship"],
        help="Outreach track",
    )
    p_lint.add_argument("--file", default="", help="Path to plain-text email file")
    p_lint.add_argument("--text", default=None, help="Inline plain-text email body")
    p_lint.add_argument("--linkedin-url", default=None, help="Expected clean LinkedIn URL")
    p_lint.add_argument("--min-words", type=int, default=None, help="Minimum word count")
    p_lint.add_argument("--max-words", type=int, default=None, help="Maximum word count")
    p_lint.add_argument("--json", action="store_true", help="Output JSON")

    p_dup = sub.add_parser("check-duplicate", help="Check target against Duplicate Radar")
    p_dup.add_argument("--org", default="", help="Organization or university name")
    p_dup.add_argument("--email", default="", help="Contact email address")
    p_dup.add_argument("--url", default="", help="Job or program URL")
    p_dup.add_argument("--dry-run", action="store_true", help="Use dry-run adapter fixtures")
    p_dup.add_argument("--json", action="store_true", help="Output JSON")

    p_sync = sub.add_parser("sync", help="Run Google Sheets & Gmail metadata sync")
    p_sync.add_argument("--dry-run", action="store_true", help="Simulate two-way sync")
    p_sync.add_argument("--json", action="store_true", help="Output JSON")

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint."""
    parser = build_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)
    config = AppConfig.from_env()

    if args.command == "quota-status":
        return _cmd_quota_status(args, config)
    if args.command == "check-visa":
        return _cmd_check_visa(args)
    if args.command == "lint-email":
        return _cmd_lint_email(args, config)
    if args.command == "check-duplicate":
        return _cmd_check_duplicate(args, config)
    if args.command == "sync":
        return _cmd_sync(args, config)

    parser.print_help()
    return 2


if __name__ == "__main__":
    sys.exit(main())
