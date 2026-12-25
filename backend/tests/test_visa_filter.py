"""Tests for the pure Visa & Europass Resume Format Guard engine."""

from __future__ import annotations

import pytest

from careeros.engines.visa_filter import (
    BLOCKLIST_REASON,
    DHAKA_EMBASSY_ALLOWLIST,
    EUROPASS_SKIP_REASON,
    NON_DHAKA_EUROPE_BLOCKLIST,
    NON_EUROPE_TARGET_REGIONS,
    evaluate_visa,
)


def test_allowlist_and_blocklist_counts() -> None:
    assert len(DHAKA_EMBASSY_ALLOWLIST) == 10
    assert len(NON_DHAKA_EUROPE_BLOCKLIST) == 20
    assert len(NON_EUROPE_TARGET_REGIONS) == 7


@pytest.mark.parametrize("country", DHAKA_EMBASSY_ALLOWLIST)
def test_all_10_dhaka_embassy_europe_countries_pass(country: str) -> None:
    result = evaluate_visa(
        country=country,
        job_description="Mechanical process engineer role using SolidWorks and SPC.",
    )
    assert result.verdict == "PASS"
    assert result.is_eligible is True
    assert result.visa_status == "PASS"
    assert result.resume_guard_status == "PASS"
    assert result.region_category == "dhaka_embassy_europe"
    assert result.reasons == []


@pytest.mark.parametrize(
    ("alias", "expected_canonical"),
    [
        ("Deutschland", "Germany"),
        ("Munich, Germany", "Germany"),
        ("Holland", "Netherlands"),
        ("The Netherlands", "Netherlands"),
        ("Liechtenstein", "Switzerland"),
        ("Vaduz, Liechtenstein", "Switzerland"),
        ("UK", "United Kingdom"),
        ("England", "United Kingdom"),
    ],
)
def test_allowlist_standard_aliases(alias: str, expected_canonical: str) -> None:
    result = evaluate_visa(country=alias, job_description="CNC fixture role.")
    assert result.verdict == "PASS"
    assert result.normalized_country == expected_canonical
    assert result.region_category == "dhaka_embassy_europe"


@pytest.mark.parametrize("country", NON_DHAKA_EUROPE_BLOCKLIST)
def test_all_20_non_dhaka_europe_blocklist_countries_block(country: str) -> None:
    result = evaluate_visa(
        country=country,
        job_description="Manufacturing quality engineer position.",
    )
    assert result.verdict == "BLOCK"
    assert result.is_eligible is False
    assert result.visa_status == "BLOCK"
    assert result.resume_guard_status == "PASS"
    assert result.region_category == "non_dhaka_europe_blocklist"
    assert result.reasons == [BLOCKLIST_REASON]


@pytest.mark.parametrize(
    ("alias", "expected_canonical"),
    [
        ("Czech Republic", "Czechia"),
        ("Prague, Czech Republic", "Czechia"),
        ("Republic of Ireland", "Ireland"),
        ("Slovak Republic", "Slovakia"),
        ("Warsaw, Poland", "Poland"),
    ],
)
def test_blocklist_standard_aliases(alias: str, expected_canonical: str) -> None:
    result = evaluate_visa(country=alias, job_description="Thermal engineer role.")
    assert result.verdict == "BLOCK"
    assert result.normalized_country == expected_canonical
    assert BLOCKLIST_REASON in result.reasons


@pytest.mark.parametrize(
    "country_input",
    ["Canada", "UAE", "Dubai", "Abu Dhabi", "Qatar", "Singapore", "Malaysia", "China", "Bangladesh"],
)
def test_non_europe_target_regions_pass(country_input: str) -> None:
    result = evaluate_visa(country=country_input, job_description="Process engineering.")
    assert result.verdict == "PASS"
    assert result.is_eligible is True
    assert result.region_category == "non_europe_target"


def test_bangladesh_optional_filter_tags() -> None:
    result = evaluate_visa(
        country="Dhaka, Bangladesh",
        job_description="Plant with 2-day weekly holiday and high growth industrial track.",
        region_tags=["2-day weekly holiday", "high growth"],
    )
    assert result.verdict == "PASS"
    assert result.normalized_country == "Bangladesh"
    assert "2-day weekly holiday" in result.tags
    assert "high growth" in result.tags


@pytest.mark.parametrize(
    "jd_snippet",
    [
        "Please apply with a Europass CV.",
        "Applicants must submit euro-pass format resume.",
        "Convert your resume to EURO PASS template before uploading.",
    ],
)
def test_europass_guard_skips_with_exact_reason(jd_snippet: str) -> None:
    result = evaluate_visa(country="Germany", job_description=jd_snippet)
    assert result.verdict == "SKIP"
    assert result.is_eligible is False
    assert result.visa_status == "PASS"
    assert result.resume_guard_status == "SKIP"
    assert result.europass_detected is True
    assert result.reasons == [EUROPASS_SKIP_REASON]


def test_blocklist_country_plus_europass_reports_both_reasons_cleanly() -> None:
    result = evaluate_visa(
        country="Poland",
        job_description="Manufacturing role in Krakow. Europass CV required.",
    )
    assert result.verdict == "BLOCK/SKIP"
    assert result.is_eligible is False
    assert result.visa_status == "BLOCK"
    assert result.resume_guard_status == "SKIP"
    assert result.europass_detected is True
    assert result.reasons == [BLOCKLIST_REASON, EUROPASS_SKIP_REASON]
