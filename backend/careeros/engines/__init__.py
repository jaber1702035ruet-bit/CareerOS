"""Pure deterministic rule engines for CareerOS."""

from __future__ import annotations

from careeros.engines.duplicate_radar import (
    PUBLIC_WEBMAIL_DOMAINS,
    check_duplicate,
    extract_email_domain,
    normalize_organization_name,
    normalize_url,
)
from careeros.engines.email_linter import (
    CORPORATE_ATTACHMENT_PHRASE,
    CORPORATE_CHECKLIST_ITEMS,
    SCHOLARSHIP_ATTACHMENT_PHRASE,
    SCHOLARSHIP_CHECKLIST_ITEMS,
    lint_email,
)
from careeros.engines.followup_engine import (
    evaluate_followups,
    generate_default_question_bank,
    generate_default_star_stories,
)
from careeros.engines.quota_guard import evaluate_quota, export_send_logs_csv
from careeros.engines.visa_filter import (
    BANGLADESH_OPTIONAL_TAGS,
    BLOCKLIST_REASON,
    DHAKA_EMBASSY_ALLOWLIST,
    EUROPASS_SKIP_REASON,
    NON_DHAKA_EUROPE_BLOCKLIST,
    NON_EUROPE_TARGET_REGIONS,
    evaluate_visa,
)

__all__ = [
    "BANGLADESH_OPTIONAL_TAGS",
    "BLOCKLIST_REASON",
    "CORPORATE_ATTACHMENT_PHRASE",
    "CORPORATE_CHECKLIST_ITEMS",
    "DHAKA_EMBASSY_ALLOWLIST",
    "EUROPASS_SKIP_REASON",
    "NON_DHAKA_EUROPE_BLOCKLIST",
    "NON_EUROPE_TARGET_REGIONS",
    "PUBLIC_WEBMAIL_DOMAINS",
    "SCHOLARSHIP_ATTACHMENT_PHRASE",
    "SCHOLARSHIP_CHECKLIST_ITEMS",
    "check_duplicate",
    "evaluate_followups",
    "evaluate_quota",
    "evaluate_visa",
    "export_send_logs_csv",
    "extract_email_domain",
    "generate_default_question_bank",
    "generate_default_star_stories",
    "lint_email",
    "normalize_organization_name",
    "normalize_url",
]
