"""Tests for the standalone CareerOS CLI runner."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from careeros.cli import main
from careeros.engines.email_linter import CORPORATE_ATTACHMENT_PHRASE


def test_cli_quota_status_visa_duplicate_and_sync(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    db_file = tmp_path / "cli_test.db"
    monkeypatch.setenv("SQLITE_DB_PATH", str(db_file))
    monkeypatch.setenv("DEMO_MODE", "true")
    monkeypatch.setenv("DRY_RUN_MODE", "true")

    assert main(["quota-status", "--dry-run", "--json"]) == 0
    quota_data = json.loads(capsys.readouterr().out)
    assert quota_data["dry_run"] is True
    assert quota_data["zone"] == "GREEN"

    assert main(["check-visa", "--country", "Poland", "--jd", "Europass CV required", "--json"]) == 0
    visa_data = json.loads(capsys.readouterr().out)
    assert visa_data["verdict"] == "BLOCK/SKIP"
    assert len(visa_data["reasons"]) == 2

    assert main(["check-duplicate", "--org", "Helios Drive Systems AG", "--dry-run", "--json"]) == 0
    dup_data = json.loads(capsys.readouterr().out)
    assert dup_data["is_duplicate"] is True

    assert main(["sync", "--dry-run", "--json"]) == 0
    sync_data = json.loads(capsys.readouterr().out)
    assert sync_data["dry_run"] is True
    assert sync_data["sheets_corporate_pulled"] == 2


def test_cli_lint_email_from_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    linkedin = "https://www.linkedin.com/in/careeros-engineer"
    monkeypatch.setenv("PROFILE_LINKEDIN_URL", linkedin)

    good_file = tmp_path / "good.txt"
    good_file.write_text(
        (
            "Dear Engineering Recruitment Team,\n"
            "Your manufacturing process engineering role matches my industrial quality "
            "control, statistical process control, and CNC fixture optimization experience "
            "where I reduced dimensional bore scrap by 34 percent, standardized Gage R&R "
            "inspection protocols across shift handovers, and cut fixture changeover "
            "downtime from 38 minutes to 14 minutes using SMED quick-change methods.\n\n"
            "Across production metrology, Value Stream Mapping, and root-cause 8D CAPA "
            "execution, I build SolidWorks and ANSYS Mechanical fixture models to suppress "
            "chatter and improve line OEE by 12.4 percentage points while reducing per-part "
            "CNC cycle times by 19 percent across aluminum and steel machining operations.\n\n"
            f"I have attached {CORPORATE_ATTACHMENT_PHRASE} for your evaluation, and further "
            f"engineering project details are available at {linkedin}. I would welcome the "
            "chance to discuss how I can support your team. Thank you very much for your "
            "time and consideration."
        ),
        encoding="utf-8",
    )
    assert main(["lint-email", "--track", "corporate", "--file", str(good_file), "--json"]) == 0
    good_out = json.loads(capsys.readouterr().out)
    assert good_out["passed"] is True

    bad_file = tmp_path / "bad.txt"
    bad_file.write_text("<b>Hi</b> see Resume_Draft.pdf", encoding="utf-8")
    assert main(["lint-email", "--track", "corporate", "--file", str(bad_file), "--json"]) == 1
    bad_out = json.loads(capsys.readouterr().out)
    assert bad_out["passed"] is False
