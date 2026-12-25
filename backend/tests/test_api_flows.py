"""End-to-end FastAPI TestClient verification across the /api/v1/* contract."""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from careeros import auth as auth_module
from careeros.config import AppConfig
from careeros.engines.email_linter import CORPORATE_ATTACHMENT_PHRASE
from careeros.main import create_app
from careeros.models import SendLogRecord, utc_now


def _valid_corp_body(linkedin_url: str) -> str:
    return (
        "Dear Engineering Recruitment Team,\n"
        "Your manufacturing process development role matches my background in SPC "
        "quality systems, modular CNC fixture design, and lean line balancing across "
        "precision mechanical assembly cells where I reduced bore scrap by 34 percent, "
        "stabilized tolerance capability across multi-shift handovers, and cut fixture "
        "changeover downtime from 38 minutes to 14 minutes using SMED quick-change methods.\n\n"
        "In addition to Gage R&R datum validation and root-cause 8D CAPA execution, "
        "I build structural FEA fixture models in SolidWorks and ANSYS Mechanical to "
        "suppress machining chatter, lift overall equipment effectiveness by 12.4 "
        "percentage points, and lower CNC cycle times by 19 percent without sacrificing "
        "surface finish or dimensional stability across aluminum and steel runs.\n\n"
        f"I have attached {CORPORATE_ATTACHMENT_PHRASE} for your review, and further "
        f"engineering details are listed at {linkedin_url}. Thank you very much for your "
        "time and consideration."
    )


def test_health_cors_targets_and_bangladesh_tags(test_config: AppConfig) -> None:
    app = create_app(test_config)
    with TestClient(app) as client:
        health = client.get(
            "/api/v1/health",
            headers={"Origin": "http://localhost:3000"},
        )
        assert health.status_code == 200
        assert health.headers.get("access-control-allow-origin") == "http://localhost:3000"
        assert health.json()["demo_mode"] is True

        bd_resp = client.get(
            "/api/v1/targets",
            params={"tag": "2-day weekly holiday"},
        )
        assert bd_resp.status_code == 200
        bd_targets = bd_resp.json()
        assert len(bd_targets) >= 1
        assert all(t["country"] == "Bangladesh" for t in bd_targets)

        poland_resp = client.get("/api/v1/targets", params={"verdict": "BLOCK"})
        assert poland_resp.status_code == 200
        assert any(t["country"] == "Poland" for t in poland_resp.json())


def test_duplicate_conflict_409_and_override_creation(test_config: AppConfig) -> None:
    app = create_app(test_config)
    with TestClient(app) as client:
        # Matches Google Sheets mock 'Helios Drive Systems AG' -> 409 Conflict
        dup_payload = {
            "track": "corporate",
            "organization_name": "Helios Drive Systems",
            "role_or_program": "Process Engineer",
            "contact_email": "new-hr@other-domain.example",
            "country": "Germany",
            "job_description": "Process engineering role.",
        }
        conflict = client.post("/api/v1/targets", json=dup_payload)
        assert conflict.status_code == 409
        assert conflict.json()["detail"]["duplicate"]["is_duplicate"] is True

        # Override succeeds with 201 Created
        dup_payload["duplicate_override"] = True
        created = client.post("/api/v1/targets", json=dup_payload)
        assert created.status_code == 201
        assert created.json()["duplicate_override"] is True
        assert created.json()["visa_verdict"] == "PASS"


def test_dispatch_blocks_visa_europass_and_unlinted_drafts_with_422(
    test_config: AppConfig,
) -> None:
    app = create_app(test_config)
    with TestClient(app) as client:
        # 1. Blocked Poland target -> draft valid -> dispatch must fail 422
        poland_body = _valid_corp_body(test_config.profile_linkedin_url)
        client.put(
            "/api/v1/drafts",
            json={
                "target_id": "seed-corp-002",
                "track": "corporate",
                "subject": "Quality Engineer Application",
                "body": poland_body,
                "checklist": {"resume_pdf": True, "portfolio_pdf": True},
            },
        )
        blocked_dispatch = client.post(
            "/api/v1/webhooks/n8n/dispatch",
            json={"target_id": "seed-corp-002", "dry_run": True},
        )
        assert blocked_dispatch.status_code == 422
        assert "BLOCK" in str(blocked_dispatch.json()["detail"]["verdict"])

        # 2. Eligible Germany target with incomplete checklist -> 422
        client.put(
            "/api/v1/drafts",
            json={
                "target_id": "seed-corp-001",
                "track": "corporate",
                "subject": "Incomplete Checklist",
                "body": poland_body,
                "checklist": {"resume_pdf": True, "portfolio_pdf": False},
            },
        )
        incomplete_dispatch = client.post(
            "/api/v1/webhooks/n8n/dispatch",
            json={"target_id": "seed-corp-001", "dry_run": True},
        )
        assert incomplete_dispatch.status_code == 422
        assert incomplete_dispatch.json()["detail"]["checklist_complete"] is False

        # 3. Unlinted draft (banned .pdf + cliche) -> 422
        bad_body = poland_body.replace(
            "Dear Engineering Recruitment Team,",
            "I hope this message finds you well. See Resume_Jaber.pdf.",
        )
        client.put(
            "/api/v1/drafts",
            json={
                "target_id": "seed-corp-001",
                "track": "corporate",
                "subject": "Bad Draft",
                "body": bad_body,
                "checklist": {"resume_pdf": True, "portfolio_pdf": True},
            },
        )
        bad_lint_dispatch = client.post(
            "/api/v1/webhooks/n8n/dispatch",
            json={"target_id": "seed-corp-001", "dry_run": True},
        )
        assert bad_lint_dispatch.status_code == 422
        assert bad_lint_dispatch.json()["detail"]["lint_passed"] is False


def test_quota_hard_lock_423_and_successful_dry_run_and_live_dispatch(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cfg = AppConfig(
        storage_backend="sqlite",
        sqlite_db_path=str(tmp_path / "dispatch.db"),
        demo_mode=False,
        dry_run_mode=True,
        n8n_webhook_url="https://n8n.example.com/webhook/careeros",
        n8n_webhook_secret="mock-secret-key",
    )
    app = create_app(cfg)
    with TestClient(app) as client:
        # Create clean target & valid draft
        tgt_resp = client.post(
            "/api/v1/targets",
            json={
                "track": "corporate",
                "organization_name": "Stuttgart Drive Tech GmbH",
                "role_or_program": "Process Engineer",
                "contact_email": "jobs@stuttgart-drive.example",
                "country": "Germany",
                "job_description": "Lean assembly and SPC quality.",
            },
        )
        assert tgt_resp.status_code == 201
        target_id = tgt_resp.json()["id"]

        draft_resp = client.put(
            "/api/v1/drafts",
            json={
                "target_id": target_id,
                "track": "corporate",
                "subject": "Application: Process Engineer — Stuttgart Drive Tech",
                "body": _valid_corp_body(cfg.profile_linkedin_url),
                "checklist": {"resume_pdf": True, "portfolio_pdf": True},
            },
        )
        assert draft_resp.status_code == 200
        assert draft_resp.json()["lint_passed"] is True
        assert draft_resp.json()["checklist_complete"] is True

        # Dry-run dispatch works and logs dry_run without consuming live quota
        dry_dispatch = client.post(
            "/api/v1/webhooks/n8n/dispatch",
            json={"target_id": target_id, "dry_run": True},
        )
        assert dry_dispatch.status_code == 200
        assert dry_dispatch.json()["status"] == "dry_run"
        assert dry_dispatch.json()["quota_status"]["rolling_24h_count"] == 0

        # Live dispatch with mocked httpx.post -> succeeds, appends sent log, marks Sent
        captured_headers: dict[str, str] = {}

        class _FakeResponse:
            status_code = 200

        def _fake_post(
            url: str, content: bytes, headers: dict[str, str], timeout: float
        ) -> _FakeResponse:
            captured_headers.update(headers)
            return _FakeResponse()

        monkeypatch.setattr(httpx, "post", _fake_post)

        live_dispatch = client.post(
            "/api/v1/webhooks/n8n/dispatch",
            json={"target_id": target_id, "dry_run": False},
        )
        assert live_dispatch.status_code == 200
        assert live_dispatch.json()["status"] == "sent"
        assert live_dispatch.json()["quota_status"]["rolling_24h_count"] == 1
        assert "X-CareerOS-Signature" in captured_headers

        updated_tgt = client.get(f"/api/v1/targets/{target_id}").json()
        assert updated_tgt["status"] == "Sent"

        # Now flood 350 additional sent logs -> total 351 -> HTTP 423 Locked!
        now = utc_now()
        for idx in range(350):
            app.state.repo.append_send_log(
                SendLogRecord(
                    id=f"flood-{idx:04d}",
                    target_id=f"flood-tgt-{idx}",
                    track="corporate",
                    organization_name=f"Flood Org {idx}",
                    contact_email=f"hr{idx}@flood{idx}.example",
                    subject="Application",
                    status="sent",
                    sent_at=now - timedelta(hours=3) + timedelta(seconds=idx),
                    demo_record=False,
                )
            )

        quota_res = client.get("/api/v1/quota")
        assert quota_res.status_code == 200
        assert quota_res.json()["rolling_24h_count"] == 351
        assert quota_res.json()["zone"] == "RED"
        assert quota_res.json()["is_locked"] is True
        assert quota_res.json()["next_slot_frees_at"] is not None

        # Create another target + draft -> dispatch MUST return HTTP 423 Locked
        t2 = client.post(
            "/api/v1/targets",
            json={
                "track": "corporate",
                "organization_name": "Bremen Fluid Systems GmbH",
                "role_or_program": "Thermal Engineer",
                "contact_email": "hr@bremen-fluid.example",
                "country": "Germany",
            },
        ).json()["id"]
        client.put(
            "/api/v1/drafts",
            json={
                "target_id": t2,
                "track": "corporate",
                "subject": "Thermal Engineer Application",
                "body": _valid_corp_body(cfg.profile_linkedin_url),
                "checklist": {"resume_pdf": True, "portfolio_pdf": True},
            },
        )
        locked_resp = client.post(
            "/api/v1/webhooks/n8n/dispatch",
            json={"target_id": t2, "dry_run": True},
        )
        assert locked_resp.status_code == 423

        csv_resp = client.get("/api/v1/quota/export")
        assert csv_resp.status_code == 200
        assert "text/csv" in csv_resp.headers["content-type"]
        assert "flood-0000" in csv_resp.text


def test_followups_interviews_settings_and_sync_flows(test_config: AppConfig) -> None:
    app = create_app(test_config)
    with TestClient(app) as client:
        # Follow-ups should surface seeded 9-day corporate & 12-day scholarship targets
        followups = client.get("/api/v1/followups")
        assert followups.status_code == 200
        due_ids = {item["target_id"] for item in followups.json()}
        assert {"seed-corp-004", "seed-schol-002"}.issubset(due_ids)

        mark = client.post("/api/v1/followups/seed-corp-004/mark-sent")
        assert mark.status_code == 200
        assert mark.json()["followup_count"] == 1
        after_ids = {item["target_id"] for item in client.get("/api/v1/followups").json()}
        assert "seed-corp-004" not in after_ids

        # Interview STAR prep persistence
        iv_list = client.get("/api/v1/interviews")
        assert iv_list.status_code == 200
        assert len(iv_list.json()) >= 2

        upsert_iv = client.put(
            "/api/v1/interviews",
            json={
                "target_id": "seed-corp-005",
                "interviewer_name": "Engr. Farhan Ahmed",
                "meeting_link": "https://meet.example.com/updated-room",
                "star_stories": {
                    "situation": "Updated bore tolerance drift scenario",
                    "task": "Stabilize Cpk >= 1.33",
                    "action": "Implemented X-bar/R SPC",
                    "result": "34% scrap reduction",
                },
                "prep_notes": "Focus on foundry gating CAPA.",
            },
        )
        assert upsert_iv.status_code == 200
        assert upsert_iv.json()["interviewer_name"] == "Engr. Farhan Ahmed"
        assert upsert_iv.json()["star_stories"]["result"] == "34% scrap reduction"

        # Settings update + validation
        bad_settings = client.patch(
            "/api/v1/settings",
            json={"linter_min_words": 200, "linter_max_words": 120},
        )
        assert bad_settings.status_code == 422

        ok_settings = client.patch(
            "/api/v1/settings",
            json={"linter_min_words": 100, "linter_max_words": 160, "academic_followup_days": 14},
        )
        assert ok_settings.status_code == 200
        assert ok_settings.json()["academic_followup_days"] == 14

        # Dry-run two-way sync
        sync_resp = client.post("/api/v1/sync", params={"dry_run": True})
        assert sync_resp.status_code == 200
        sync_data = sync_resp.json()
        assert sync_data["dry_run"] is True
        assert sync_data["sheets_corporate_pulled"] == 2
        assert sync_data["sheets_scholarship_pulled"] == 1
        assert sync_data["gmail_sent_scanned"] == 2

        # Toggling demo_mode to false hides demo records cleanly
        client.patch("/api/v1/settings", json={"demo_mode": False})
        hidden_targets = client.get("/api/v1/targets").json()
        assert all(not t["demo_record"] for t in hidden_targets)


def test_firebase_auth_single_owner_lock(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cfg = AppConfig(
        storage_backend="sqlite",
        sqlite_db_path=str(tmp_path / "auth.db"),
        demo_mode=False,
        auth_mode="firebase",
        allowed_owner_email="owner@example.com",
    )
    app = create_app(cfg)

    def _fake_verify(token: str, config: AppConfig) -> dict[str, Any]:
        if token == "valid-owner":
            return {"email": "owner@example.com", "email_verified": True}
        if token == "wrong-user":
            return {"email": "intruder@example.com", "email_verified": True}
        raise ValueError("Invalid token")

    monkeypatch.setattr(auth_module, "verify_firebase_bearer_token", _fake_verify)

    with TestClient(app) as client:
        # Health remains accessible
        assert client.get("/api/v1/health").status_code == 200
        # Missing Bearer token -> 401
        assert client.get("/api/v1/targets").status_code == 401
        # Wrong email -> 403
        assert (
            client.get(
                "/api/v1/targets", headers={"Authorization": "Bearer wrong-user"}
            ).status_code
            == 403
        )
        # Valid owner -> 200
        ok = client.get(
            "/api/v1/targets", headers={"Authorization": "Bearer valid-owner"}
        )
        assert ok.status_code == 200


def test_root_health_and_allowed_origins_cors(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(
        "ALLOWED_ORIGINS",
        "https://careeros.vercel.app/, http://localhost:3000",
    )
    monkeypatch.setenv("STORAGE_BACKEND", "sqlite")
    monkeypatch.setenv("SQLITE_DB_PATH", str(tmp_path / "cors.db"))
    monkeypatch.setenv("DEMO_MODE", "false")
    cfg = AppConfig.from_env()
    assert cfg.cors_origins == ["https://careeros.vercel.app", "http://localhost:3000"]

    app = create_app(cfg)
    with TestClient(app) as client:
        health_resp = client.get(
            "/health",
            headers={"Origin": "https://careeros.vercel.app"},
        )
        assert health_resp.status_code == 200
        assert health_resp.json()["status"] == "ok"
        assert (
            health_resp.headers.get("access-control-allow-origin")
            == "https://careeros.vercel.app"
        )

        blocked_origin_resp = client.get(
            "/health",
            headers={"Origin": "https://evil.example"},
        )
        assert blocked_origin_resp.status_code == 200
        assert "access-control-allow-origin" not in blocked_origin_resp.headers
