"""Pure deterministic Email Craft Linter engine."""

from __future__ import annotations

import re
from collections.abc import Mapping

from careeros.models import ChecklistItemStatus, LintEvaluateResult, LintIssue, Track

CORPORATE_ATTACHMENT_PHRASE: str = "my resume and mechanical engineering portfolio"
SCHOLARSHIP_ATTACHMENT_PHRASE: str = (
    "my CV, official Provisional Certificate, and English Medium of Instruction (MOI) Certificate"
)

CORPORATE_CHECKLIST_ITEMS: tuple[tuple[str, str], ...] = (
    ("resume_pdf", "Resume (PDF)"),
    ("portfolio_pdf", "Mechanical Engineering Portfolio (PDF)"),
)

SCHOLARSHIP_CHECKLIST_ITEMS: tuple[tuple[str, str], ...] = (
    ("cv_pdf", "Academic CV (PDF)"),
    ("provisional_certificate_pdf", "Official Provisional Certificate (PDF)"),
    ("moi_certificate_pdf", "English Medium of Instruction (MOI) Certificate (PDF)"),
)

_HTML_TAG_RE = re.compile(r"</?[a-zA-Z][^>]*>")

_MARKDOWN_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("Markdown bold (**text**)", re.compile(r"\*\*[^\s*][^*]*?\*\*")),
    ("Markdown bold (__text__)", re.compile(r"__[^\s_][^_]*?__")),
    ("Markdown italic (*text*)", re.compile(r"(?<!\*)\*(?!\*)[^\s*][^*]*?(?<!\*)\*(?!\*)")),
    ("Markdown heading (#)", re.compile(r"(?m)^#{1,6}\s+.*$")),
    ("Markdown link ([text](url))", re.compile(r"\[[^\]]+\]\([^)]+\)")),
    ("Markdown fenced code block", re.compile(r"```[\s\S]*?```")),
    ("Markdown inline backticks", re.compile(r"`[^`\n]+`")),
)

_REDIRECT_DOMAINS_OR_PARAMS: tuple[str, ...] = (
    "google.com/url",
    "lnkd.in/",
    "bit.ly/",
    "tinyurl.com/",
    "safelinks.protection.outlook.com",
    "urldefense.proofpoint.com",
    "sendgrid.net",
    "utm_source=",
)

_URL_RE = re.compile(
    r"(?:https?://[^\s<>\"')\]}]+|(?:www\.)?(?:lnkd\.in|bit\.ly|tinyurl\.com)/[^\s<>\"')\]}]+)",
    re.IGNORECASE,
)

_FILENAME_OR_EXT_RE = re.compile(
    r"(?i)(?:\b(?:resume|cv|portfolio|moi|certificate)_[a-z0-9_.\-]*|[\w.\-]*\.(?:pdf|docx|zip)(?!\w))"
)

_PAGE_COUNT_RE = re.compile(
    r"(?i)\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|single|double)[-\s]+pages?\b"
)

_ROBOTIC_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("Robotic phrase 'unmodified'", re.compile(r"(?i)\bunmodified\b")),
    (
        "Robotic phrase 'verified production data'",
        re.compile(r"(?i)\bverified\s+production\s+data\b"),
    ),
)

_CLICHE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "Generic cliche 'I hope this message finds you well'",
        re.compile(r"(?i)\bi\s+hope\s+this\s+(?:message|email)\s+finds\s+you\s+well\b"),
    ),
    (
        "Generic cliche 'I am writing to express my interest'",
        re.compile(r"(?i)\bi\s+am\s+writing\s+to\s+express\s+my\s+interest\b"),
    ),
    (
        "Generic cliche 'To whom it may concern'",
        re.compile(r"(?i)\bto\s+whom\s+it\s+may\s+concern\b"),
    ),
)

_CURRENCY_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"(?i)\b(?:bdt|taka)\b"),
    re.compile(r"৳"),
    re.compile(r"(?i)\btk\.?\s*\d[\d,]*(?:\.\d+)?"),
)

_CORPORATE_PHRASE_RE = re.compile(
    r"my\s+resume\s+and\s+mechanical\s+engineering\s+portfolio",
    re.IGNORECASE,
)

_SCHOLARSHIP_PHRASE_RE = re.compile(
    r"my\s+cv,\s*official\s+provisional\s+certificate,\s*and\s+english\s+medium\s+of\s+instruction\s*\(\s*moi\s*\)\s+certificate",
    re.IGNORECASE,
)


def _add_regex_issues(
    issues: list[LintIssue],
    text: str,
    pattern: re.Pattern[str],
    rule_code: str,
    message: str,
) -> None:
    for match in pattern.finditer(text):
        issues.append(
            LintIssue(
                rule_code=rule_code,
                severity="error",
                message=message,
                start_offset=match.start(),
                end_offset=match.end(),
                matched_text=match.group(0),
            )
        )


def lint_email(
    track: Track,
    body: str,
    linkedin_url: str = "https://www.linkedin.com/in/careeros-engineer",
    min_words: int = 130,
    max_words: int = 185,
    checklist: Mapping[str, bool] | None = None,
) -> LintEvaluateResult:
    """Validate outreach email plain text, structure, banned tokens, and required artifacts."""
    normalized = body.replace("\r\n", "\n").replace("\r", "\n")
    issues: list[LintIssue] = []

    # 1. HTML tags
    _add_regex_issues(
        issues,
        normalized,
        _HTML_TAG_RE,
        "FMT_HTML_TAG",
        "HTML tags are forbidden; outreach body must be plain text only.",
    )

    # 2. Markdown syntax (avoid double-counting inside fenced blocks for inline spans)
    seen_md_spans: set[tuple[int, int]] = set()
    for desc, pattern in _MARKDOWN_PATTERNS:
        for match in pattern.finditer(normalized):
            span = (match.start(), match.end())
            if any(s <= span[0] and span[1] <= e for s, e in seen_md_spans):
                continue
            seen_md_spans.add(span)
            issues.append(
                LintIssue(
                    rule_code="FMT_MARKDOWN",
                    severity="error",
                    message=f"{desc} is forbidden; outreach body must be plain text only.",
                    start_offset=match.start(),
                    end_offset=match.end(),
                    matched_text=match.group(0),
                )
            )

    # 3. Redirect-wrapped or tracking-parameter URLs
    found_urls: list[re.Match[str]] = []
    for match in _URL_RE.finditer(normalized):
        found_urls.append(match)
        url_text = match.group(0)
        low_url = url_text.lower()
        if any(token in low_url for token in _REDIRECT_DOMAINS_OR_PARAMS):
            issues.append(
                LintIssue(
                    rule_code="URL_REDIRECT_OR_TRACKER",
                    severity="error",
                    message="Redirect-wrapped or tracking URLs (utm_source/shorteners) are forbidden.",
                    start_offset=match.start(),
                    end_offset=match.end(),
                    matched_text=url_text,
                )
            )

    # 4. Structure: strictly 3 non-empty paragraphs and word count bounds
    stripped = normalized.strip()
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", stripped) if p.strip()] if stripped else []
    paragraph_count = len(paragraphs)
    if paragraph_count != 3:
        issues.append(
            LintIssue(
                rule_code="STR_THREE_PARAGRAPHS",
                severity="error",
                message=f"Email must contain strictly 3 non-empty paragraphs (found {paragraph_count}).",
                start_offset=0,
                end_offset=0,
                matched_text="",
            )
        )

    words = re.findall(r"\S+", normalized)
    word_count = len(words)
    if word_count < min_words or word_count > max_words:
        issues.append(
            LintIssue(
                rule_code="STR_WORD_COUNT",
                severity="error",
                message=(
                    f"Word count must be between {min_words} and {max_words} words "
                    f"(found {word_count})."
                ),
                start_offset=0,
                end_offset=0,
                matched_text="",
            )
        )

    # 5. Banned filenames & extensions
    _add_regex_issues(
        issues,
        normalized,
        _FILENAME_OR_EXT_RE,
        "BAN_FILENAME_OR_EXT",
        "Literal filenames or extensions (.pdf/.docx/.zip, Resume_, CV_, Portfolio_, MOI_, Certificate_) are forbidden.",
    )

    # 6. Page-count mentions
    _add_regex_issues(
        issues,
        normalized,
        _PAGE_COUNT_RE,
        "BAN_PAGE_COUNT",
        "Page-count mentions (e.g., 1-page, 2-page, two pages) are forbidden.",
    )

    # 7. Robotic phrases
    for desc, pattern in _ROBOTIC_PATTERNS:
        _add_regex_issues(
            issues,
            normalized,
            pattern,
            "BAN_ROBOTIC_PHRASE",
            f"{desc} is forbidden.",
        )

    # 8. Generic cliches
    for desc, pattern in _CLICHE_PATTERNS:
        _add_regex_issues(
            issues,
            normalized,
            pattern,
            "BAN_GENERIC_CLICHE",
            f"{desc} is forbidden.",
        )

    # 9. Local currency mentions
    for pattern in _CURRENCY_PATTERNS:
        _add_regex_issues(
            issues,
            normalized,
            pattern,
            "BAN_LOCAL_CURRENCY",
            "Local currency references (BDT, Taka, Tk, ৳) are forbidden.",
        )

    # 10. Required clean LinkedIn URL matching configured linkedin_url
    expected_linkedin = linkedin_url.strip().rstrip("/")
    has_clean_linkedin = False
    if expected_linkedin:
        for match in found_urls:
            raw_url = match.group(0).rstrip(".,;:!?")
            low_raw = raw_url.lower()
            if "?" in raw_url or any(tok in low_raw for tok in _REDIRECT_DOMAINS_OR_PARAMS):
                continue
            if raw_url.rstrip("/").lower() == expected_linkedin.lower():
                has_clean_linkedin = True
                break

    if not has_clean_linkedin:
        issues.append(
            LintIssue(
                rule_code="REQ_LINKEDIN_URL",
                severity="error",
                message=f"Email must include the exact clean LinkedIn URL: {expected_linkedin}",
                start_offset=0,
                end_offset=0,
                matched_text="",
            )
        )

    # 11. Required natural attachment reference + checklist
    if track == "corporate":
        required_phrase = CORPORATE_ATTACHMENT_PHRASE
        phrase_found = bool(_CORPORATE_PHRASE_RE.search(normalized))
        checklist_defs = CORPORATE_CHECKLIST_ITEMS
    else:
        required_phrase = SCHOLARSHIP_ATTACHMENT_PHRASE
        phrase_found = bool(_SCHOLARSHIP_PHRASE_RE.search(normalized))
        checklist_defs = SCHOLARSHIP_CHECKLIST_ITEMS

    if not phrase_found:
        issues.append(
            LintIssue(
                rule_code="REQ_ATTACHMENT_PHRASE",
                severity="error",
                message=f'Email must include natural attachment reference: "{required_phrase}".',
                start_offset=0,
                end_offset=0,
                matched_text="",
            )
        )

    checklist_map = checklist or {}
    required_checklist = [
        ChecklistItemStatus(
            key=key,
            label=label,
            checked=bool(checklist_map.get(key, False)),
        )
        for key, label in checklist_defs
    ]
    checklist_complete = all(item.checked for item in required_checklist)

    issues.sort(key=lambda item: (item.start_offset, item.end_offset, item.rule_code))
    passed = not any(item.severity == "error" for item in issues)

    return LintEvaluateResult(
        passed=passed,
        word_count=word_count,
        paragraph_count=paragraph_count,
        min_words=min_words,
        max_words=max_words,
        issues=issues,
        required_attachment_phrase=required_phrase,
        required_checklist=required_checklist,
        checklist_complete=checklist_complete,
        clean_plain_text=normalized,
    )
