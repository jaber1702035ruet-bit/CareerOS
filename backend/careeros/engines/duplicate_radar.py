"""Pure deterministic Duplicate Radar engine."""

from __future__ import annotations

import re
from collections.abc import Sequence
from difflib import SequenceMatcher
from urllib.parse import parse_qsl, urlencode, urlsplit

from careeros.models import (
    DuplicateCandidateRecord,
    DuplicateCheckRequest,
    DuplicateCheckResult,
    DuplicateMatch,
)

PUBLIC_WEBMAIL_DOMAINS: frozenset[str] = frozenset(
    {
        "gmail.com",
        "yahoo.com",
        "outlook.com",
        "hotmail.com",
        "icloud.com",
        "proton.me",
    }
)

FUZZY_ORG_THRESHOLD: float = 0.86

_TRACKING_QUERY_KEYS: frozenset[str] = frozenset(
    {
        "fbclid",
        "ref",
        "source",
        "gclid",
        "mc_cid",
        "mc_eid",
    }
)

_UNIVERSITY_OF_RE = re.compile(r"\buniversity\s+of\b", re.IGNORECASE)
_LEGAL_SUFFIX_RE = re.compile(
    r"\b(?:gmbh|ag|ltd|inc|llc|corp|co|plc)\b",
    re.IGNORECASE,
)
_PUNCT_RE = re.compile(r"[^\w\s]+", re.UNICODE)
_MULTISPACE_RE = re.compile(r"\s+")


def normalize_organization_name(name: str) -> str:
    """Normalize organization names by stripping legal suffixes and 'University of'."""
    raw = name.strip().lower()
    if not raw:
        return ""

    cleaned = _PUNCT_RE.sub(" ", raw)
    cleaned = _UNIVERSITY_OF_RE.sub(" ", cleaned)
    cleaned = _LEGAL_SUFFIX_RE.sub(" ", cleaned)
    cleaned = _MULTISPACE_RE.sub(" ", cleaned).strip()

    if not cleaned:
        fallback = _MULTISPACE_RE.sub(" ", _PUNCT_RE.sub(" ", raw)).strip()
        return fallback
    return cleaned


def normalize_url(url: str) -> str:
    """Normalize a URL by stripping scheme, www., trailing slash, and tracking params."""
    raw = url.strip()
    if not raw:
        return ""

    candidate = raw if "://" in raw else f"https://{raw}"
    parsed = urlsplit(candidate)
    host = parsed.netloc.lower().strip()
    if host.startswith("www."):
        host = host[4:]

    path = re.sub(r"/{2,}", "/", parsed.path).rstrip("/")
    kept_params = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if not k.lower().startswith("utm_") and k.lower() not in _TRACKING_QUERY_KEYS
    ]
    kept_params.sort(key=lambda item: (item[0].lower(), item[1]))
    query = urlencode(kept_params)

    normalized = f"{host}{path}"
    if query:
        normalized = f"{normalized}?{query}"
    return normalized


def extract_email_domain(email: str) -> str:
    """Extract lowercase email domain or empty string if invalid."""
    raw = email.strip().lower()
    if "@" not in raw or " " in raw:
        return ""
    local, _, domain = raw.partition("@")
    if not local or not domain or "." not in domain:
        return ""
    return domain


def check_duplicate(
    request: DuplicateCheckRequest,
    candidates: Sequence[DuplicateCandidateRecord],
    fuzzy_threshold: float = FUZZY_ORG_THRESHOLD,
) -> DuplicateCheckResult:
    """Run exact and fuzzy duplicate checks across targets, send logs, and external sources."""
    req_email = request.contact_email.strip().lower()
    req_domain = extract_email_domain(req_email)
    req_org = normalize_organization_name(request.organization_name)
    req_url = normalize_url(request.job_url)

    matches: list[DuplicateMatch] = []

    for candidate in candidates:
        if request.exclude_target_id and candidate.record_id == request.exclude_target_id:
            continue

        cand_email = candidate.contact_email.strip().lower()
        cand_domain = extract_email_domain(cand_email)
        cand_org = normalize_organization_name(candidate.organization_name)
        cand_url = normalize_url(candidate.job_url)

        reasons: list[str] = []
        best_type: str | None = None
        best_conf: float = 0.0

        if req_email and cand_email and req_email == cand_email:
            reasons.append("Exact contact email match")
            best_type = "EXACT"
            best_conf = 1.0

        if req_url and cand_url and req_url == cand_url:
            reasons.append("Exact URL match")
            best_type = "EXACT"
            best_conf = 1.0

        if req_org and cand_org and req_org == cand_org:
            reasons.append("Exact normalized organization match")
            best_type = "EXACT"
            best_conf = 1.0

        if (
            req_domain
            and cand_domain
            and req_domain == cand_domain
            and req_domain not in PUBLIC_WEBMAIL_DOMAINS
            and req_email != cand_email
        ):
            reasons.append(f"Corporate email domain match ({req_domain})")
            if best_type is None:
                best_type = "EXACT"
                best_conf = max(best_conf, 0.92)

        if (
            req_org
            and cand_org
            and req_org != cand_org
            and len(req_org) >= 2
            and len(cand_org) >= 2
        ):
            ratio = SequenceMatcher(None, req_org, cand_org).ratio()
            req_tokens = [t for t in req_org.split() if len(t) >= 2]
            cand_tokens = [t for t in cand_org.split() if len(t) >= 2]
            token_subset = (
                len(req_tokens) >= 2
                and len(cand_tokens) >= 2
                and (
                    set(req_tokens).issubset(set(cand_tokens))
                    or set(cand_tokens).issubset(set(req_tokens))
                )
            )
            if ratio >= fuzzy_threshold:
                reasons.append(f"Fuzzy organization match ({ratio:.0%})")
                if best_type is None:
                    best_type = "FUZZY"
                    best_conf = round(ratio, 4)
            elif token_subset:
                reasons.append("Fuzzy partial organization token match")
                if best_type is None:
                    best_type = "FUZZY"
                    best_conf = max(0.88, round(ratio, 4))

        if reasons and best_type is not None:
            matches.append(
                DuplicateMatch(
                    source=candidate.source,
                    record_id=candidate.record_id,
                    organization_name=candidate.organization_name,
                    contact_email=candidate.contact_email,
                    job_url=candidate.job_url,
                    prior_contact_date=candidate.prior_contact_date,
                    status=candidate.status,
                    match_reason="; ".join(reasons),
                    match_type=best_type,  # type: ignore[arg-type]
                    confidence=round(best_conf, 4),
                )
            )

    matches.sort(
        key=lambda m: (
            0 if m.match_type == "EXACT" else 1,
            -m.confidence,
            m.source,
            m.organization_name,
        )
    )

    if not matches:
        return DuplicateCheckResult(
            is_duplicate=False,
            match_type="NONE",
            confidence=0.0,
            matches=[],
            normalized_organization=req_org,
            normalized_url=req_url,
            email_domain=req_domain,
        )

    top = matches[0]
    return DuplicateCheckResult(
        is_duplicate=True,
        match_type=top.match_type,
        confidence=top.confidence,
        matches=matches,
        normalized_organization=req_org,
        normalized_url=req_url,
        email_domain=req_domain,
    )
