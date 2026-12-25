"""Two-way Google Sheets adapter for Corporate & 2027 Scholarship trackers."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from pydantic import BaseModel, ConfigDict

from careeros.config import AppConfig
from careeros.models import (
    DuplicateCandidateRecord,
    TargetRecord,
    TargetStatus,
    Track,
    ensure_utc,
    utc_now,
)


class SheetRowRecord(BaseModel):
    """Normalized row pulled from or pushed to Google Sheets."""

    model_config = ConfigDict(extra="ignore")

    external_row_id: str
    track: Track
    organization_name: str
    role_or_program: str
    contact_name: str = ""
    contact_email: str = ""
    country: str = ""
    city: str = ""
    job_url: str = ""
    job_description: str = ""
    status: TargetStatus = "Discovered"
    prior_contact_date: datetime | None = None
    notes: str = ""
    demo_record: bool = False


def _mock_sheet_rows(now: datetime | None = None) -> list[SheetRowRecord]:
    base_now = ensure_utc(now) or utc_now()
    return [
        SheetRowRecord(
            external_row_id="sheet-corp-mock-001",
            track="corporate",
            organization_name="Helios Drive Systems AG",
            role_or_program="Manufacturing Process Engineer",
            contact_name="Katrin Weber",
            contact_email="talent@helios-drive.example",
            country="Germany",
            city="Stuttgart",
            job_url="https://helios-drive.example/careers/mfg-process-01",
            job_description="Process optimization, SPC, and CNC fixture design in Stuttgart.",
            status="Sent",
            prior_contact_date=base_now - timedelta(days=12),
            notes="Mock Google Sheets corporate prior outreach fixture.",
            demo_record=True,
        ),
        SheetRowRecord(
            external_row_id="sheet-corp-mock-002",
            track="corporate",
            organization_name="Rheinmetallurgic Foundry GmbH",
            role_or_program="Quality Control & Metrology Engineer",
            contact_name="Lukas Meyer",
            contact_email="careers@rhein-foundry.example",
            country="Germany",
            city="Aachen",
            job_url="https://rhein-foundry.example/jobs/qc-2026",
            job_description="Incoming foundry metrology, Gage R&R, and 8D corrective action.",
            status="Discovered",
            prior_contact_date=None,
            notes="Imported from Corporate tracker sheet.",
            demo_record=True,
        ),
        SheetRowRecord(
            external_row_id="sheet-schol-mock-001",
            track="scholarship",
            organization_name="Chalmers Thermal Propulsion Lab",
            role_or_program="2027 PhD Position in Conjugate Heat Transfer",
            contact_name="Prof. Astrid Lindholm",
            contact_email="astrid.lindholm@chalmers-thermal.example",
            country="Sweden",
            city="Gothenburg",
            job_url="https://chalmers-thermal.example/phd-2027",
            job_description="Funded 2027 PhD in forced-convection heat exchangers and CFD.",
            status="Sent",
            prior_contact_date=base_now - timedelta(days=15),
            notes="Mock Google Sheets 2027 scholarship prior outreach fixture.",
            demo_record=True,
        ),
    ]


class SheetsAdapter:
    """Two-way Google Sheets sync adapter with --dry-run fixture mode."""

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
            "Google OAuth credentials are not configured for live Sheets sync."
        )

    def _fetch_sheet_values(
        self, spreadsheet_id: str, track: Track, access_token: str
    ) -> list[SheetRowRecord]:
        url = (
            f"https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}/values/A1:M500"
        )
        resp = httpx.get(
            url,
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=20.0,
        )
        resp.raise_for_status()
        values: list[list[Any]] = resp.json().get("values", [])
        if len(values) <= 1:
            return []

        rows: list[SheetRowRecord] = []
        for idx, row in enumerate(values[1:], start=2):
            padded = row + [""] * max(0, 12 - len(row))
            org = str(padded[0]).strip()
            role = str(padded[1]).strip()
            if not org or not role:
                continue
            raw_status = str(padded[8]).strip() or "Discovered"
            valid_status: TargetStatus = (
                raw_status
                if raw_status
                in {
                    "Discovered",
                    "Filtered",
                    "Drafted",
                    "Sent",
                    "Follow-Up Due",
                    "Replied",
                    "Interview",
                    "Offer / Accepted",
                    "Archived",
                }
                else "Discovered"
            )
            prior_dt = ensure_utc(str(padded[9]).strip()) if str(padded[9]).strip() else None
            rows.append(
                SheetRowRecord(
                    external_row_id=f"sheet-{track}-row-{idx}",
                    track=track,
                    organization_name=org,
                    role_or_program=role,
                    contact_name=str(padded[2]).strip(),
                    contact_email=str(padded[3]).strip(),
                    country=str(padded[4]).strip(),
                    city=str(padded[5]).strip(),
                    job_url=str(padded[6]).strip(),
                    job_description=str(padded[7]).strip(),
                    status=valid_status,
                    prior_contact_date=prior_dt,
                    notes=str(padded[10]).strip(),
                    demo_record=False,
                )
            )
        return rows

    def pull_rows(
        self,
        dry_run: bool = True,
        include_demo: bool = True,
    ) -> tuple[list[SheetRowRecord], list[str]]:
        """Pull Corporate and Scholarship rows from Google Sheets or dry-run fixtures."""
        if dry_run:
            if not include_demo:
                return [], []
            return _mock_sheet_rows(), []

        warnings: list[str] = []
        corp_id = self.config.google_sheets_corporate_id.strip()
        schol_id = self.config.google_sheets_scholarship_id.strip()
        if not corp_id and not schol_id:
            warnings.append(
                "Live Sheets sync skipped: GOOGLE_SHEETS_CORPORATE_ID and GOOGLE_SHEETS_SCHOLARSHIP_ID are empty."
            )
            return [], warnings

        try:
            token = self._obtain_access_token()
        except Exception as exc:
            warnings.append(f"Live Sheets authentication unavailable: {exc}")
            return [], warnings

        collected: list[SheetRowRecord] = []
        if corp_id:
            collected.extend(self._fetch_sheet_values(corp_id, "corporate", token))
        else:
            warnings.append("GOOGLE_SHEETS_CORPORATE_ID not configured.")

        if schol_id:
            collected.extend(self._fetch_sheet_values(schol_id, "scholarship", token))
        else:
            warnings.append("GOOGLE_SHEETS_SCHOLARSHIP_ID not configured.")

        return collected, warnings

    def push_targets(
        self,
        targets: list[TargetRecord],
        dry_run: bool = True,
    ) -> tuple[int, list[str]]:
        """Push local targets back to configured Google Sheets (simulated in dry-run)."""
        if dry_run:
            return len(targets), []

        warnings: list[str] = []
        corp_id = self.config.google_sheets_corporate_id.strip()
        schol_id = self.config.google_sheets_scholarship_id.strip()
        if not corp_id and not schol_id:
            warnings.append("Live Sheets push skipped: no spreadsheet IDs configured.")
            return 0, warnings

        try:
            token = self._obtain_access_token()
        except Exception as exc:
            warnings.append(f"Live Sheets push skipped: {exc}")
            return 0, warnings

        pushed = 0
        for track, sheet_id in (("corporate", corp_id), ("scholarship", schol_id)):
            if not sheet_id:
                continue
            track_targets = [t for t in targets if t.track == track and not t.demo_record]
            values: list[list[str]] = [
                [
                    "organization_name",
                    "role_or_program",
                    "contact_name",
                    "contact_email",
                    "country",
                    "city",
                    "job_url",
                    "job_description",
                    "status",
                    "sent_at",
                    "notes",
                    "visa_verdict",
                ]
            ]
            for target in track_targets:
                values.append(
                    [
                        target.organization_name,
                        target.role_or_program,
                        target.contact_name,
                        target.contact_email,
                        target.country,
                        target.city,
                        target.job_url,
                        target.job_description,
                        target.status,
                        target.sent_at.isoformat() if target.sent_at else "",
                        target.notes,
                        target.visa_verdict,
                    ]
                )
            url = (
                f"https://sheets.googleapis.com/v4/spreadsheets/{sheet_id}"
                f"/values/A1:L{len(values)}?valueInputOption=USER_ENTERED"
            )
            resp = httpx.put(
                url,
                headers={"Authorization": f"Bearer {token}"},
                json={"values": values},
                timeout=20.0,
            )
            resp.raise_for_status()
            pushed += len(track_targets)

        return pushed, warnings

    def get_external_contacts(
        self,
        dry_run: bool = True,
        include_demo: bool = True,
    ) -> list[DuplicateCandidateRecord]:
        """Return external Sheets contacts formatted for Duplicate Radar."""
        rows, _ = self.pull_rows(dry_run=dry_run, include_demo=include_demo)
        return [
            DuplicateCandidateRecord(
                source=f"sheets_{row.track}",
                record_id=row.external_row_id,
                organization_name=row.organization_name,
                contact_name=row.contact_name,
                contact_email=row.contact_email,
                job_url=row.job_url,
                prior_contact_date=row.prior_contact_date,
                status=row.status,
                demo_record=row.demo_record,
            )
            for row in rows
        ]
