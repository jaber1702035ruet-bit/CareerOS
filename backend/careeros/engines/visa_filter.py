"""Deterministic Visa Eligibility & Europass Resume Format Guard engine."""

from __future__ import annotations

import re
from collections.abc import Sequence

from careeros.models import VisaEvaluateResult, VisaVerdict

BLOCKLIST_REASON: str = "Requires out-of-country embassy travel for National Type D visa"
EUROPASS_SKIP_REASON: str = "Skip jobs requiring Europass conversion; keep original resume format"

DHAKA_EMBASSY_ALLOWLIST: tuple[str, ...] = (
    "Germany",
    "Netherlands",
    "France",
    "Switzerland",
    "Denmark",
    "Norway",
    "Sweden",
    "Spain",
    "Italy",
    "United Kingdom",
)

NON_DHAKA_EUROPE_BLOCKLIST: tuple[str, ...] = (
    "Poland",
    "Czechia",
    "Austria",
    "Belgium",
    "Slovakia",
    "Hungary",
    "Romania",
    "Bulgaria",
    "Croatia",
    "Finland",
    "Estonia",
    "Lithuania",
    "Latvia",
    "Luxembourg",
    "Portugal",
    "Ireland",
    "Greece",
    "Malta",
    "Cyprus",
    "Slovenia",
)

NON_EUROPE_TARGET_REGIONS: tuple[str, ...] = (
    "Canada",
    "UAE",
    "Qatar",
    "Singapore",
    "Malaysia",
    "China",
    "Bangladesh",
)

BANGLADESH_OPTIONAL_TAGS: tuple[str, ...] = (
    "2-day weekly holiday",
    "high growth",
)

_ALLOWLIST_ALIASES: dict[str, str] = {
    "germany": "Germany",
    "de": "Germany",
    "deutschland": "Germany",
    "federal republic of germany": "Germany",
    "netherlands": "Netherlands",
    "the netherlands": "Netherlands",
    "nl": "Netherlands",
    "holland": "Netherlands",
    "france": "France",
    "fr": "France",
    "french republic": "France",
    "switzerland": "Switzerland",
    "ch": "Switzerland",
    "swiss confederation": "Switzerland",
    "liechtenstein": "Switzerland",
    "li": "Switzerland",
    "principality of liechtenstein": "Switzerland",
    "switzerland / liechtenstein": "Switzerland",
    "denmark": "Denmark",
    "dk": "Denmark",
    "norway": "Norway",
    "no": "Norway",
    "sweden": "Sweden",
    "se": "Sweden",
    "spain": "Spain",
    "es": "Spain",
    "kingdom of spain": "Spain",
    "italy": "Italy",
    "it": "Italy",
    "italian republic": "Italy",
    "united kingdom": "United Kingdom",
    "uk": "United Kingdom",
    "u.k.": "United Kingdom",
    "gb": "United Kingdom",
    "great britain": "United Kingdom",
    "england": "United Kingdom",
    "scotland": "United Kingdom",
    "wales": "United Kingdom",
    "northern ireland": "United Kingdom",
}

_BLOCKLIST_ALIASES: dict[str, str] = {
    "poland": "Poland",
    "pl": "Poland",
    "republic of poland": "Poland",
    "czechia": "Czechia",
    "czech republic": "Czechia",
    "cz": "Czechia",
    "austria": "Austria",
    "at": "Austria",
    "republic of austria": "Austria",
    "belgium": "Belgium",
    "be": "Belgium",
    "kingdom of belgium": "Belgium",
    "slovakia": "Slovakia",
    "sk": "Slovakia",
    "slovak republic": "Slovakia",
    "hungary": "Hungary",
    "hu": "Hungary",
    "romania": "Romania",
    "ro": "Romania",
    "bulgaria": "Bulgaria",
    "bg": "Bulgaria",
    "croatia": "Croatia",
    "hr": "Croatia",
    "finland": "Finland",
    "fi": "Finland",
    "estonia": "Estonia",
    "ee": "Estonia",
    "lithuania": "Lithuania",
    "lt": "Lithuania",
    "latvia": "Latvia",
    "lv": "Latvia",
    "luxembourg": "Luxembourg",
    "lu": "Luxembourg",
    "portugal": "Portugal",
    "pt": "Portugal",
    "ireland": "Ireland",
    "ie": "Ireland",
    "republic of ireland": "Ireland",
    "greece": "Greece",
    "gr": "Greece",
    "hellenic republic": "Greece",
    "malta": "Malta",
    "mt": "Malta",
    "cyprus": "Cyprus",
    "cy": "Cyprus",
    "republic of cyprus": "Cyprus",
    "slovenia": "Slovenia",
    "si": "Slovenia",
}

_NON_EUROPE_ALIASES: dict[str, str] = {
    "canada": "Canada",
    "ca": "Canada",
    "uae": "UAE",
    "u.a.e.": "UAE",
    "united arab emirates": "UAE",
    "dubai": "UAE",
    "abu dhabi": "UAE",
    "sharjah": "UAE",
    "qatar": "Qatar",
    "qa": "Qatar",
    "doha": "Qatar",
    "singapore": "Singapore",
    "sg": "Singapore",
    "malaysia": "Malaysia",
    "my": "Malaysia",
    "kuala lumpur": "Malaysia",
    "china": "China",
    "cn": "China",
    "prc": "China",
    "people's republic of china": "China",
    "peoples republic of china": "China",
    "bangladesh": "Bangladesh",
    "bd": "Bangladesh",
    "dhaka": "Bangladesh",
    "chattogram": "Bangladesh",
    "chittagong": "Bangladesh",
    "gazipur": "Bangladesh",
    "rajshahi": "Bangladesh",
}

_EUROPASS_REGEX = re.compile(r"\beuro[\s\-]*pass\b", re.IGNORECASE)
_TWO_DAY_HOLIDAY_REGEX = re.compile(
    r"\b(?:2[-\s]?day\s+weekly\s+holiday|two[-\s]?day\s+weekly\s+holiday|2\s+weekly\s+holidays)\b",
    re.IGNORECASE,
)
_HIGH_GROWTH_REGEX = re.compile(r"\bhigh[\s\-]+growth\b", re.IGNORECASE)


def _lookup_country(country_raw: str) -> tuple[str, str]:
    """Resolve raw country/location text into (canonical_country, region_category)."""
    cleaned = re.sub(r"\s+", " ", country_raw.strip())
    if not cleaned:
        return "", "unknown"

    candidates = [cleaned]
    parts = [p.strip(" ()[]") for p in re.split(r"[,/|()]+", cleaned) if p.strip(" ()[]")]
    for part in reversed(parts):
        if part not in candidates:
            candidates.append(part)

    for candidate in candidates:
        key = candidate.lower()
        if key in _ALLOWLIST_ALIASES:
            return _ALLOWLIST_ALIASES[key], "dhaka_embassy_europe"
        if key in _BLOCKLIST_ALIASES:
            return _BLOCKLIST_ALIASES[key], "non_dhaka_europe_blocklist"
        if key in _NON_EUROPE_ALIASES:
            return _NON_EUROPE_ALIASES[key], "non_europe_target"

    return cleaned, "unknown"


def _collect_tags(
    normalized_country: str,
    region_category: str,
    job_description: str,
    explicit_tags: Sequence[str] | None,
) -> list[str]:
    tags: list[str] = []

    def add_tag(tag: str) -> None:
        clean = tag.strip()
        if clean and clean.lower() not in {t.lower() for t in tags}:
            tags.append(clean)

    if explicit_tags:
        for tag in explicit_tags:
            low = tag.strip().lower()
            if low in {"2-day weekly holiday", "two-day weekly holiday"}:
                add_tag("2-day weekly holiday")
            elif low in {"high growth", "high-growth"}:
                add_tag("high growth")
            else:
                add_tag(tag)

    if normalized_country == "Bangladesh":
        if _TWO_DAY_HOLIDAY_REGEX.search(job_description):
            add_tag("2-day weekly holiday")
        if _HIGH_GROWTH_REGEX.search(job_description):
            add_tag("high growth")
    elif region_category == "dhaka_embassy_europe":
        add_tag("Dhaka-Embassy Europe")
    elif region_category == "non_europe_target":
        add_tag("Non-Europe Target")

    return tags


def evaluate_visa(
    country: str,
    job_description: str = "",
    region_tags: Sequence[str] | None = None,
) -> VisaEvaluateResult:
    """Evaluate Dhaka-embassy visa eligibility and Europass resume guard rules."""
    normalized_country, region_category = _lookup_country(country)
    europass_detected = bool(_EUROPASS_REGEX.search(job_description or ""))

    reasons: list[str] = []
    if region_category == "non_dhaka_europe_blocklist":
        visa_status: str = "BLOCK"
        reasons.append(BLOCKLIST_REASON)
    else:
        visa_status = "PASS"

    if europass_detected:
        resume_guard_status: str = "SKIP"
        reasons.append(EUROPASS_SKIP_REASON)
    else:
        resume_guard_status = "PASS"

    if visa_status == "BLOCK" and resume_guard_status == "SKIP":
        verdict: VisaVerdict = "BLOCK/SKIP"
    elif visa_status == "BLOCK":
        verdict = "BLOCK"
    elif resume_guard_status == "SKIP":
        verdict = "SKIP"
    else:
        verdict = "PASS"

    tags = _collect_tags(
        normalized_country=normalized_country,
        region_category=region_category,
        job_description=job_description or "",
        explicit_tags=region_tags,
    )

    return VisaEvaluateResult(
        country_input=country,
        normalized_country=normalized_country,
        verdict=verdict,
        is_eligible=(verdict == "PASS"),
        visa_status=visa_status,  # type: ignore[arg-type]
        resume_guard_status=resume_guard_status,  # type: ignore[arg-type]
        europass_detected=europass_detected,
        region_category=region_category,  # type: ignore[arg-type]
        reasons=reasons,
        tags=tags,
    )
