"""Tests for the pure Rolling 24-Hour Gmail Quota Guard engine."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from careeros.engines.quota_guard import evaluate_quota, export_send_logs_csv
from careeros.models import SendLogRecord


def _make_logs(count: int, now: datetime, age_hours: float = 2.0, status: str = "sent") -> list[SendLogRecord]:
    logs: list[SendLogRecord] = []
    for idx in range(count):
        logs.append(
            SendLogRecord(
                id=f"log-{idx:04d}",
                target_id=f"tgt-{idx:04d}",
                draft_id=f"drf-{idx:04d}",
                track="corporate",
                organization_name=f"Org {idx}",
                contact_email=f"hr{idx}@org{idx}.example",
                subject=f"Application {idx}",
                status=status,  # type: ignore[arg-type]
                source="local",
                external_message_id=f"ext-{idx:04d}",
                sent_at=now - timedelta(hours=age_hours) + timedelta(seconds=idx),
                demo_record=False,
            )
        )
    return logs


def test_quota_green_amber_red_thresholds_and_next_slot_frees() -> None:
    now = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)

    # 300 -> GREEN
    q300 = evaluate_quota(_make_logs(300, now), now=now)
    assert q300.rolling_24h_count == 300
    assert q300.zone == "GREEN"
    assert q300.is_locked is False
    assert q300.next_slot_frees_at is None
    assert q300.remaining_to_cap == 100
    assert q300.remaining_to_lock == 51

    # 301 -> AMBER
    q301 = evaluate_quota(_make_logs(301, now), now=now)
    assert q301.rolling_24h_count == 301
    assert q301.zone == "AMBER"
    assert q301.is_locked is False

    # 350 -> AMBER (not locked yet)
    q350 = evaluate_quota(_make_logs(350, now), now=now)
    assert q350.rolling_24h_count == 350
    assert q350.zone == "AMBER"
    assert q350.is_locked is False
    assert q350.remaining_to_lock == 1

    # 351 -> RED Hard Lock, frees when oldest expires at +24h
    logs_351 = _make_logs(351, now, age_hours=10.0)
    q351 = evaluate_quota(logs_351, now=now)
    assert q351.rolling_24h_count == 351
    assert q351.zone == "RED"
    assert q351.is_locked is True
    assert q351.remaining_to_lock == 0
    assert q351.next_slot_frees_at == logs_351[0].sent_at + timedelta(hours=24)

    # 355 -> RED Hard Lock, unlocks only when 5th oldest expires
    logs_355 = _make_logs(355, now, age_hours=10.0)
    q355 = evaluate_quota(logs_355, now=now)
    assert q355.is_locked is True
    assert q355.next_slot_frees_at == logs_355[4].sent_at + timedelta(hours=24)


def test_rolling_24h_boundary_expiry_and_dry_run_exclusion() -> None:
    now = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)
    just_inside = SendLogRecord(
        id="inside",
        target_id="t1",
        track="corporate",
        organization_name="Inside Org",
        contact_email="a@inside.example",
        subject="Inside",
        status="sent",
        sent_at=now - timedelta(hours=23, minutes=59, seconds=59),
    )
    just_outside = SendLogRecord(
        id="outside",
        target_id="t2",
        track="corporate",
        organization_name="Outside Org",
        contact_email="a@outside.example",
        subject="Outside",
        status="sent",
        sent_at=now - timedelta(hours=24, seconds=1),
    )
    dry_run_log = SendLogRecord(
        id="dry",
        target_id="t3",
        track="corporate",
        organization_name="Dry Org",
        contact_email="a@dry.example",
        subject="Dry",
        status="dry_run",
        sent_at=now - timedelta(hours=1),
    )

    res = evaluate_quota([just_inside, just_outside, dry_run_log], now=now)
    assert res.rolling_24h_count == 1
    assert res.zone == "GREEN"


def test_external_gmail_deduplication_and_csv_export() -> None:
    now = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)
    local = _make_logs(2, now, age_hours=3.0)
    # Duplicate by external_message_id + unique third entry
    external = [
        SendLogRecord(
            id="gmail-dup",
            target_id="ext-1",
            track="corporate",
            organization_name="Org 0",
            contact_email="hr0@org0.example",
            subject="Application 0",
            status="sent",
            source="gmail_sync",
            external_message_id="ext-0000",
            sent_at=local[0].sent_at,
        ),
        SendLogRecord(
            id="gmail-new",
            target_id="ext-2",
            track="scholarship",
            organization_name="KTH",
            contact_email="prof@kth.example",
            subject="2027 PhD",
            status="sent",
            source="gmail_sync",
            external_message_id="ext-unique-99",
            sent_at=now - timedelta(hours=1),
        ),
    ]
    res = evaluate_quota(local, external_gmail_sent=external, now=now)
    assert res.rolling_24h_count == 3
    assert len(res.daily_history) >= 14
    today_bucket = next(p for p in res.daily_history if p.date == "2026-12-25")
    assert today_bucket.count == 3

    csv_text = export_send_logs_csv(local)
    lines = csv_text.strip().splitlines()
    assert lines[0].startswith("id,target_id,draft_id,track,organization_name")
    assert len(lines) == 3
