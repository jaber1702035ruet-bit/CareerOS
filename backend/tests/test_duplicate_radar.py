"""Tests for the pure Duplicate Radar engine."""

from __future__ import annotations

from datetime import datetime, timezone

from careeros.engines.duplicate_radar import (
    PUBLIC_WEBMAIL_DOMAINS,
    check_duplicate,
    extract_email_domain,
    normalize_organization_name,
    normalize_url,
)
from careeros.models import DuplicateCandidateRecord, DuplicateCheckRequest


def test_organization_normalization_strips_legal_suffixes_and_university_of() -> None:
    assert normalize_organization_name("Nordic Precision Dynamics GmbH") == "nordic precision dynamics"
    assert normalize_organization_name("Helios Drive Systems AG") == "helios drive systems"
    assert normalize_organization_name("Acme Robotics Co., Ltd.") == "acme robotics"
    assert normalize_organization_name("Global Turbines Inc.") == "global turbines"
    assert normalize_organization_name("Apex Castings LLC") == "apex castings"
    assert normalize_organization_name("Precision Foundry Corp.") == "precision foundry"
    assert normalize_organization_name("Midland Tooling Plc") == "midland tooling"
    assert normalize_organization_name("University of Stuttgart") == "stuttgart"


def test_url_normalization_strips_scheme_www_slash_and_tracking_params() -> None:
    u1 = normalize_url("https://www.nordic-precision.example/jobs/mfg-01/?utm_source=linkedin&ref=feed")
    u2 = normalize_url("http://nordic-precision.example/jobs/mfg-01?fbclid=12345&source=board")
    assert u1 == "nordic-precision.example/jobs/mfg-01"
    assert u1 == u2

    u3 = normalize_url("https://jobs.example.com/posting?id=42&utm_medium=email")
    assert u3 == "jobs.example.com/posting?id=42"


def test_email_domain_extraction_and_public_webmail_exclusion() -> None:
    assert extract_email_domain("HR@Nordic-Precision.example") == "nordic-precision.example"
    assert extract_email_domain("invalid-email") == ""

    for domain in ("gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "proton.me"):
        assert domain in PUBLIC_WEBMAIL_DOMAINS
        candidates = [
            DuplicateCandidateRecord(
                source="local_target",
                record_id="t1",
                organization_name="Alpha Foundry",
                contact_email=f"alice@{domain}",
            )
        ]
        # Different email on same public webmail domain & different org -> NOT duplicate
        non_dup = check_duplicate(
            DuplicateCheckRequest(
                organization_name="Beta Heat Exchangers",
                contact_email=f"bob@{domain}",
            ),
            candidates,
        )
        assert non_dup.is_duplicate is False
        assert non_dup.match_type == "NONE"

        # Exact same email on public webmail domain -> STILL matches EXACT!
        exact_dup = check_duplicate(
            DuplicateCheckRequest(
                organization_name="Beta Heat Exchangers",
                contact_email=f"alice@{domain}",
            ),
            candidates,
        )
        assert exact_dup.is_duplicate is True
        assert exact_dup.match_type == "EXACT"
        assert exact_dup.confidence == 1.0


def test_corporate_domain_match_and_fuzzy_threshold() -> None:
    prior_date = datetime(2026, 12, 10, 12, 0, tzinfo=timezone.utc)
    candidates = [
        DuplicateCandidateRecord(
            source="sheets_corporate",
            record_id="row-1",
            organization_name="Nordic Precision Dynamics GmbH",
            contact_email="careers@nordic-precision.example",
            job_url="https://www.nordic-precision.example/jobs/1",
            prior_contact_date=prior_date,
            status="Sent",
        ),
        DuplicateCandidateRecord(
            source="gmail_sent",
            record_id="msg-1",
            organization_name="University of Stuttgart",
            contact_email="prof.mueller@uni-stuttgart.example",
            prior_contact_date=prior_date,
            status="Sent",
        ),
    ]

    # Exact normalized org after stripping GmbH
    exact_org = check_duplicate(
        DuplicateCheckRequest(organization_name="Nordic Precision Dynamics"),
        candidates,
    )
    assert exact_org.is_duplicate is True
    assert exact_org.match_type == "EXACT"
    assert exact_org.matches[0].source == "sheets_corporate"
    assert exact_org.matches[0].prior_contact_date == prior_date

    # Fuzzy org match (>= 0.86)
    fuzzy_org = check_duplicate(
        DuplicateCheckRequest(organization_name="Nordic Precision Dynamic"),
        candidates,
    )
    assert fuzzy_org.is_duplicate is True
    assert fuzzy_org.match_type == "FUZZY"
    assert fuzzy_org.confidence >= 0.86

    # Corporate domain-only match (different local part, different org string)
    domain_match = check_duplicate(
        DuplicateCheckRequest(
            organization_name="NPD Engineering Division",
            contact_email="hiring@nordic-precision.example",
        ),
        candidates,
    )
    assert domain_match.is_duplicate is True
    assert "Corporate email domain match" in domain_match.matches[0].match_reason

    # Unrelated org & email -> no false positive (even with University of prefix)
    no_match = check_duplicate(
        DuplicateCheckRequest(
            organization_name="University of Munich",
            contact_email="prof@tum.example",
        ),
        candidates,
    )
    assert no_match.is_duplicate is False
    assert no_match.match_type == "NONE"


def test_exclude_target_id_prevents_self_match() -> None:
    candidates = [
        DuplicateCandidateRecord(
            source="local_target",
            record_id="tgt-self",
            organization_name="Krono Works GmbH",
            contact_email="hr@krono-works.example",
        )
    ]
    res = check_duplicate(
        DuplicateCheckRequest(
            organization_name="Krono Works GmbH",
            contact_email="hr@krono-works.example",
            exclude_target_id="tgt-self",
        ),
        candidates,
    )
    assert res.is_duplicate is False


def test_partial_multi_token_fuzzy_match() -> None:
    candidates = [
        DuplicateCandidateRecord(
            source="local_target",
            record_id="tgt-1",
            organization_name="Nordic Precision Dynamics GmbH",
            contact_email="careers@nordic-precision.example",
            status="Drafted",
        )
    ]
    partial = check_duplicate(
        DuplicateCheckRequest(organization_name="Nordic Precision"),
        candidates,
    )
    assert partial.is_duplicate is True
    assert partial.match_type == "FUZZY"
    assert partial.confidence >= 0.88

    single_token = check_duplicate(
        DuplicateCheckRequest(organization_name="Nordic"),
        candidates,
    )
    assert single_token.is_duplicate is False
