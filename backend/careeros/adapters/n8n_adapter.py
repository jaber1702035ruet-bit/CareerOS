"""Outbound n8n webhook dispatch adapter supporting dry-run and HMAC-signed live POST."""

from __future__ import annotations

import hashlib
import hmac
import json
from typing import Any

import httpx
from pydantic import BaseModel, ConfigDict

from careeros.config import AppConfig
from careeros.models import DraftRecord, TargetRecord, utc_now


class N8nDispatchTransportResult(BaseModel):
    """Low-level transport outcome from n8n webhook dispatch."""

    model_config = ConfigDict(extra="ignore")

    ok: bool
    dry_run: bool
    webhook_url_configured: bool
    http_status: int | None = None
    message: str


class N8nAdapter:
    """Dispatches gated outreach payloads to an n8n webhook or simulates in dry-run."""

    def __init__(self, config: AppConfig) -> None:
        self.config = config

    def dispatch(
        self,
        target: TargetRecord,
        draft: DraftRecord,
        dry_run: bool = True,
    ) -> N8nDispatchTransportResult:
        """Dispatch outbound email payload to n8n or simulate cleanly in dry-run mode."""
        webhook_url = self.config.n8n_webhook_url.strip()
        webhook_configured = bool(webhook_url)

        payload: dict[str, Any] = {
            "event": "careeros.outreach.dispatch",
            "dispatched_at": utc_now().isoformat(),
            "target_id": target.id,
            "draft_id": draft.id,
            "track": target.track,
            "organization_name": target.organization_name,
            "role_or_program": target.role_or_program,
            "contact_name": target.contact_name,
            "contact_email": target.contact_email,
            "country": target.country,
            "subject": draft.subject,
            "body": draft.body,
            "checklist": draft.checklist,
            "dry_run": dry_run,
        }

        if dry_run:
            return N8nDispatchTransportResult(
                ok=True,
                dry_run=True,
                webhook_url_configured=webhook_configured,
                http_status=200,
                message="Simulated n8n webhook dispatch in --dry-run mode.",
            )

        if not webhook_configured:
            return N8nDispatchTransportResult(
                ok=False,
                dry_run=False,
                webhook_url_configured=False,
                http_status=None,
                message="N8N_WEBHOOK_URL is not configured for live dispatch.",
            )

        raw_body = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
        headers = {
            "Content-Type": "application/json",
            "X-CareerOS-Track": target.track,
        }
        secret = self.config.n8n_webhook_secret.strip()
        if secret:
            sig = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
            headers["X-CareerOS-Signature"] = f"sha256={sig}"

        resp = httpx.post(
            webhook_url,
            content=raw_body,
            headers=headers,
            timeout=20.0,
        )
        ok = 200 <= resp.status_code < 300
        return N8nDispatchTransportResult(
            ok=ok,
            dry_run=False,
            webhook_url_configured=True,
            http_status=resp.status_code,
            message=(
                "Dispatched outreach payload to n8n webhook."
                if ok
                else f"n8n webhook returned HTTP {resp.status_code}."
            ),
        )
