"""Pure deterministic Rolling 24-Hour Gmail Quota Guard engine."""

from __future__ import annotations

import csv
import io
from collections import defaultdict
from collections.abc import Sequence
from datetime import date, datetime, timedelta, timezone

from careeros.models import QuotaDailyPoint, QuotaStatusResult, QuotaZone, SendLogRecord, ensure_utc, utc_now


def _deduplicate_sent_records(
    local_logs: Sequence[SendLogRecord],
    external_gmail_sent: Sequence[SendLogRecord] | None = None,
) -> list[SendLogRecord]:
    """Combine local sent logs and external Gmail sent records without double counting."""
    sent_records: list[SendLogRecord] = [log for log in local_logs if log.status == "sent"]
    if not external_gmail_sent:
        return sent_records

    known_ext_ids = {
        log.external_message_id.strip()
        for log in sent_records
        if log.external_message_id and log.external_message_id.strip()
    }
    known_ids = {log.id for log in sent_records}

    for ext in external_gmail_sent:
        if ext.status != "sent":
            continue
        if ext.id in known_ids:
            continue
        if ext.external_message_id and ext.external_message_id.strip() in known_ext_ids:
            continue

        ext_email = ext.contact_email.strip().lower()
        ext_subj = ext.subject.strip().lower()
        ext_ts = ensure_utc(ext.sent_at)
        assert ext_ts is not None

        is_near_duplicate = False
        for local in sent_records:
            local_ts = ensure_utc(local.sent_at)
            assert local_ts is not None
            if (
                local.contact_email.strip().lower() == ext_email
                and local.subject.strip().lower() == ext_subj
                and abs((ext_ts - local_ts).total_seconds()) <= 120.0
            ):
                is_near_duplicate = True
                break

        if not is_near_duplicate:
            sent_records.append(ext)
            known_ids.add(ext.id)
            if ext.external_message_id:
                known_ext_ids.add(ext.external_message_id.strip())

    return sent_records


def evaluate_quota(
    send_logs: Sequence[SendLogRecord],
    external_gmail_sent: Sequence[SendLogRecord] | None = None,
    now: datetime | None = None,
    hard_cap: int = 400,
    warning_threshold: int = 301,
    lock_threshold: int = 351,
    history_days: int = 14,
    dry_run: bool = False,
) -> QuotaStatusResult:
    """Compute rolling 24h send count, zone (GREEN/AMBER/RED), hard-lock state, and daily history."""
    window_end = ensure_utc(now) or utc_now()
    window_start = window_end - timedelta(hours=24)

    deduped = _deduplicate_sent_records(send_logs, external_gmail_sent)

    active_timestamps: list[datetime] = []
    daily_counts: dict[date, int] = defaultdict(int)

    for record in deduped:
        sent_at = ensure_utc(record.sent_at)
        assert sent_at is not None
        daily_counts[sent_at.astimezone(timezone.utc).date()] += 1
        if window_start <= sent_at <= window_end:
            active_timestamps.append(sent_at)

    active_timestamps.sort()
    rolling_count = len(active_timestamps)

    if rolling_count >= lock_threshold:
        zone: QuotaZone = "RED"
        is_locked = True
    elif rolling_count >= warning_threshold:
        zone = "AMBER"
        is_locked = False
    else:
        zone = "GREEN"
        is_locked = False

    next_slot_frees_at: datetime | None = None
    if is_locked and active_timestamps:
        expire_index = rolling_count - lock_threshold
        if 0 <= expire_index < len(active_timestamps):
            next_slot_frees_at = active_timestamps[expire_index] + timedelta(hours=24)

    today_utc = window_end.astimezone(timezone.utc).date()
    all_dates = set(daily_counts.keys())
    for offset in range(max(1, history_days)):
        all_dates.add(today_utc - timedelta(days=offset))

    daily_history = [
        QuotaDailyPoint(date=day.isoformat(), count=daily_counts.get(day, 0))
        for day in sorted(all_dates)
    ]

    return QuotaStatusResult(
        rolling_24h_count=rolling_count,
        hard_cap=hard_cap,
        warning_threshold=warning_threshold,
        lock_threshold=lock_threshold,
        remaining_to_cap=max(0, hard_cap - rolling_count),
        remaining_to_lock=max(0, lock_threshold - rolling_count),
        zone=zone,
        is_locked=is_locked,
        next_slot_frees_at=next_slot_frees_at,
        window_start=window_start,
        window_end=window_end,
        daily_history=daily_history,
        dry_run=dry_run,
    )


def export_send_logs_csv(send_logs: Sequence[SendLogRecord]) -> str:
    """Serialize append-only send logs as deterministic UTF-8 CSV."""
    output = io.StringIO()
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(
        [
            "id",
            "target_id",
            "draft_id",
            "track",
            "organization_name",
            "contact_email",
            "subject",
            "status",
            "source",
            "external_message_id",
            "sent_at",
            "demo_record",
        ]
    )

    ordered = sorted(
        send_logs,
        key=lambda item: ensure_utc(item.sent_at) or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )
    for record in ordered:
        sent_at = ensure_utc(record.sent_at)
        writer.writerow(
            [
                record.id,
                record.target_id,
                record.draft_id or "",
                record.track,
                record.organization_name,
                record.contact_email,
                record.subject,
                record.status,
                record.source,
                record.external_message_id or "",
                sent_at.isoformat() if sent_at else "",
                str(record.demo_record).lower(),
            ]
        )

    return output.getvalue()
