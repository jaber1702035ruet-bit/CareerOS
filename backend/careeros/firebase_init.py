"""Shared Firebase Admin SDK initialization supporting file and inline JSON env credentials."""

from __future__ import annotations

import base64
import json
from typing import Any

from careeros.config import AppConfig


def _parse_service_account_json(raw_value: str) -> dict[str, Any]:
    text = raw_value.strip()
    if text.startswith("{"):
        parsed = json.loads(text)
    else:
        decoded = base64.b64decode(text).decode("utf-8")
        parsed = json.loads(decoded)
    if not isinstance(parsed, dict):
        raise ValueError("FIREBASE_SERVICE_ACCOUNT_JSON must decode to a JSON object.")
    return parsed


def ensure_firebase_app(
    config: AppConfig | None = None,
    project_id: str = "",
) -> None:
    """Idempotently initialize firebase_admin using inline JSON env or ADC file."""
    import firebase_admin  # type: ignore[import-not-found]
    from firebase_admin import credentials  # type: ignore[import-not-found]

    if firebase_admin._apps:
        return

    resolved_project = (
        config.firebase_project_id if config is not None else project_id
    ).strip()
    raw_sa = (
        config.firebase_service_account_json if config is not None else ""
    ).strip()

    options = {"projectId": resolved_project} if resolved_project else None

    if raw_sa:
        cred_dict = _parse_service_account_json(raw_sa)
        cred = credentials.Certificate(cred_dict)
        firebase_admin.initialize_app(cred, options=options)
        return

    firebase_admin.initialize_app(options=options)
