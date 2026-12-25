"""Tests for Follow-Up Cadence Engine and Interview STAR Question Bank."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from careeros.engines.followup_engine import (
    evaluate_followups,
    generate_default_question_bank,
    generate_default_star_stories,
)
from careeros.models import TargetRecord


def _make_sent_target(
    target_id: str,
    track: str,
    sent_at: datetime,
    last_followup_at: datetime | None = None,
    status: str = "Sent",
) -> TargetRecord:
    return TargetRecord(
        id=target_id,
        track=track,  # type: ignore[arg-type]
        organization_name=f"Org {target_id}",
        role_or_program="Process Engineer" if track == "corporate" else "2027 PhD Thermal",
        contact_name="Hiring Lead",
        contact_email="contact@example.com",
        country="Germany",
        status=status,  # type: ignore[arg-type]
        sent_at=sent_at,
        last_followup_at=last_followup_at,
        created_at=sent_at - timedelta(days=1),
        updated_at=sent_at,
    )


def test_corporate_7d_and_academic_10_to_14d_followup_cadence() -> None:
    now = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)
    corp_6d = _make_sent_target("c6", "corporate", now - timedelta(days=6, hours=23))
    corp_7d = _make_sent_target("c7", "corporate", now - timedelta(days=7))
    schol_9d = _make_sent_target("s9", "scholarship", now - timedelta(days=9))
    schol_10d = _make_sent_target("s10", "scholarship", now - timedelta(days=10))
    schol_14d = _make_sent_target("s14", "scholarship", now - timedelta(days=14))
    replied = _make_sent_target("r1", "corporate", now - timedelta(days=15), status="Replied")
    followed_up_recently = _make_sent_target(
        "f1",
        "corporate",
        sent_at=now - timedelta(days=14),
        last_followup_at=now - timedelta(days=3),
    )

    due_10 = evaluate_followups(
        [corp_6d, corp_7d, schol_9d, schol_10d, schol_14d, replied, followed_up_recently],
        corporate_followup_days=7,
        academic_followup_days=10,
        now=now,
    )
    assert {item.target_id for item in due_10} == {"c7", "s10", "s14"}

    due_14 = evaluate_followups(
        [corp_7d, schol_10d, schol_14d],
        corporate_followup_days=7,
        academic_followup_days=14,
        now=now,
    )
    assert {item.target_id for item in due_14} == {"c7", "s14"}


def test_default_star_and_technical_question_bank_covers_all_pillars() -> None:
    bank = generate_default_question_bank(
        track="corporate",
        role_or_program="Manufacturing Process Engineer",
        organization_name="Nordic Precision Dynamics GmbH",
    )
    categories = {q.category for q in bank}
    assert {
        "industrial_qc",
        "foundry_machining",
        "process_development",
        "thermal_mechanical_thesis",
        "behavioral_star",
    }.issubset(categories)

    corp_star = generate_default_star_stories("corporate", "QC Engineer", "Nordic")
    schol_star = generate_default_star_stories("scholarship", "PhD Thermal", "KTH")
    assert {"situation", "task", "action", "result"} == set(corp_star.keys())
    assert {"situation", "task", "action", "result"} == set(schol_star.keys())
