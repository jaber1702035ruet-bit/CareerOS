"""Read-only Gmail Sent/Drafts metadata adapter for deduplication and 24h quota."""

from __future__ import annotations

from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from careeros.config import AppConfig
from careeros.models import (
    DuplicateCandidateRecord,
    SendLogRecord,
    ensure_utc,
    utc_now,
)


def _mock_gmail_sent(now: datetime | None = None) -> list[SendLogRecord]:
    base_now = ensure_utc(now) or utc_now()
    return [
        SendLogRecord(
            id="gmail-sent-mock-001",
            target_id="external-gmail-001",
            draft_id=None,
            track="corporate",
            organization_name="Krono Precision Works GmbH",
            contact_email="recruiting@krono-works.example",
            subject="Process Development Engineer Application",
            status="sent",
            source="gmail_sync",
            external_message_id="mock-gmail-msg-001",
            sent_at=base_now - timedelta(hours=5),
            demo_record=True,
        ),
        SendLogRecord(
            id="gmail-sent-mock-002",
            target_id="external-gmail-002",
            draft_id=None,
            track="scholarship",
            organization_name="Politecnico Thermal Lab",
            contact_email="matteo.conti@polimi-thermal.example",
            subject="2027 PhD Inquiry — Conjugate Heat Transfer",
            status="sent",
            source="gmail_sync",
            external_message_id="mock-gmail-msg-002",
            sent_at=base_now - timedelta(days=4),
            demo_record=True,
        ),
    ]


def _mock_gmail_drafts(now: datetime | None = None) -> list[DuplicateCandidateRecord]:
    base_now = ensure_utc(now) or utc_now()
    return [
        DuplicateCandidateRecord(
            source="gmail_draft",
            record_id="mock-gmail-draft-001",
            organization_name="Aalborg Wind Turbines A/S",
            contact_name="Soren Nielsen",
            contact_email="soren.nielsen@aalborg-wind.example",
            job_url="",
            prior_contact_date=base_now - timedelta(days=2),
            status="Draft",
            demo_record=True,
        )
    ]


class GmailAdapter:
    """Read-only Gmail adapter returning metadata for Sent messages and Drafts."""

    def __init__(self, config: AppConfig) -> None:
        self.config = config

    def _obtain_access_token(self) -> str:
        if (
            self.config.google_oauth_client_id
            and self.config.google_oauth_client_secret
            and self.config.google_oauth_refresh_token
        ):
            resp = httpx.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "client_id": self.config.google_oauth_client_id,
                    "client_secret": self.config.google_oauth_client_secret,
                    "refresh_token": self.config.google_oauth_refresh_token,
                    "grant_type": "refresh_token",
                },
                timeout=15.0,
            )
            resp.raise_for_status()
            token = resp.json().get("access_token", "")
            if token:
                return str(token)
        raise RuntimeError(
            "Google OAuth credentials are not configured for live Gmail metadata sync."
        )

    @staticmethod
    def _extract_headers(payload: dict[str, Any]) -> dict[str, str]:
        headers: dict[str, str] = {}
        for item in payload.get("headers", []):
            name = str(item.get("name", "")).lower()
            value = str(item.get("value", ""))
            if name:
                headers[name] = value
        return headers

    def list_sent_metadata(
        self,
        dry_run: bool = True,
        include_demo: bool = True,
    ) -> tuple[list[SendLogRecord], list[str]]:
        """Fetch read-only Sent message metadata for rolling 24h quota and dedup."""
        if dry_run:
            if not include_demo:
                return [], []
            return _mock_gmail_sent(), []

        warnings: list[str] = []
        try:
            token = self._obtain_access_token()
        except Exception as exc:
            warnings.append(f"Live Gmail sent metadata skipped: {exc}")
            return [], warnings

        resp = httpx.get(
            "https://gmail.googleapis.com/gmail/v1/users/me/messages",
            params={"labelIds": "SENT", "maxResults": 100},
            headers={"Authorization": f"Bearer {token}"},
            timeout=20.0,
        )
        resp.raise_for_status()
        messages = resp.json().get("messages", [])

        logs: list[SendLogRecord] = []
        for msg in messages:
            msg_id = str(msg.get("id", ""))
            if not msg_id:
                continue
            detail = httpx.get(
                f"https://gmail.googleapis.com/gmail/v1/users/me/messages/{msg_id}",
                params={"format": "metadata", "metadataHeaders": ["To", "Subject", "Date"]},
                headers={"Authorization": f"Bearer {token}"},
                timeout=15.0,
            )
            detail.raise_for_status()
            data = detail.json()
            headers = self._extract_headers(data.get("payload", {}))
            raw_date = headers.get("date", "")
            sent_dt = utc_now()
            if raw_date:
                try:
                    sent_dt = ensure_utc(parsedate_to_datetime(raw_date)) or utc_now()
                except Exception:
                    sent_dt = utc_now()
            to_email = headers.get("to", "")
            subject = headers.get("subject", "(No Subject)")
            track = "scholarship" if "phd" in subject.lower() or "scholarship" in subject.lower() else "corporate"
            logs.append(
                SendLogRecord(
                    id=f"gmail-sent-{msg_id}",
                    target_id=f"external-gmail-{msg_id}",
                    draft_id=None,
                    track=track,
                    organization_name=to_email.split("@")[-1] if "@" in to_email else to_email,
                    contact_email=to_email,
                    subject=subject,
                    status="sent",
                    source="gmail_sync",
                    external_message_id=msg_id,
                    sent_at=sent_dt,
                    demo_record=False,
                )
            )
        return logs, warnings

    def list_draft_metadata(
        self,
        dry_run: bool = True,
        include_demo: bool = True,
    ) -> tuple[list[DuplicateCandidateRecord], list[str]]:
        """Fetch read-only Draft metadata for Duplicate Radar."""
        if dry_run:
            if not include_demo:
                return [], []
            return _mock_gmail_drafts(), []

        warnings: list[str] = []
        try:
            token = self._obtain_access_token()
        except Exception as exc:
            warnings.append(f"Live Gmail draft metadata skipped: {exc}")
            return [], warnings

        resp = httpx.get(
            "https://gmail.googleapis.com/gmail/v1/users/me/drafts",
            params={"maxResults": 50},
            headers={"Authorization": f"Bearer {token}"},
            timeout=20.0,
        )
        resp.raise_for_status()
        drafts = resp.json().get("drafts", [])

        results: list[DuplicateCandidateRecord] = []
        for item in drafts:
            draft_id = str(item.get("id", ""))
            if not draft_id:
                continue
            detail = httpx.get(
                f"https://gmail.googleapis.com/gmail/v1/users/me/drafts/{draft_id}",
                params={"format": "metadata"},
                headers={"Authorization": f"Bearer {token}"},
                timeout=15.0,
            )
            detail.raise_for_status()
            payload = detail.json().get("message", {}).get("payload", {})
            headers = self._extract_headers(payload)
            to_email = headers.get("to", "")
            results.append(
                DuplicateCandidateRecord(
                    source="gmail_draft",
                    record_id=draft_id,
                    organization_name=to_email.split("@")[-1] if "@" in to_email else "",
                    contact_email=to_email,
                    status="Draft",
                    demo_record=False,
                )
            )
        return results, warnings

    def get_external_contacts(
        self,
        dry_run: bool = True,
        include_demo: bool = True,
    ) -> list[DuplicateCandidateRecord]:
        """Return combined Gmail Sent & Draft metadata formatted for Duplicate Radar."""
        sent_logs, _ = self.list_sent_metadata(dry_run=dry_run, include_demo=include_demo)
        drafts, _ = self.list_draft_metadata(dry_run=dry_run, include_demo=include_demo)
        candidates: list[DuplicateCandidateRecord] = [
            DuplicateCandidateRecord(
                source="gmail_sent",
                record_id=log.id,
                organization_name=log.organization_name,
                contact_email=log.contact_email,
                prior_contact_date=log.sent_at,
                status="Sent",
                demo_record=log.demo_record,
            )
            for log in sent_logs
        ]
        candidates.extend(drafts)
        return candidates
