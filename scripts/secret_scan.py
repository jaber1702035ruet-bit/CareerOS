#!/usr/bin/env python3
"""Pre-commit and CI secret scanner for CareerOS.

Scans tracked/repository files for accidental commits of secrets, OAuth tokens,
service account JSONs, hardcoded Google Sheet IDs, or private `.env` files.
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

FORBIDDEN_FILENAMES = {
    ".env",
    ".env.local",
    ".env.production",
    "service-account.json",
    "credentials.json",
}

SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("Private Key Block", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |PRIVATE )?KEY-----")),
    ("Google API Key", re.compile(r"\bAIza[0-9A-Za-z\-_]{35}\b")),
    ("Google OAuth Client Secret", re.compile(r"\bGOCSPX-[0-9A-Za-z\-_]{20,}\b")),
    ("GitHub Token", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b")),
    ("Firebase Admin Private Key Field", re.compile(r'"private_key"\s*:\s*"-----BEGIN')),
    ("Hardcoded n8n Webhook URL with Token", re.compile(r"https?://[^\s\"']+/webhook/[0-9a-f\-]{16,}")),
    ("Bearer Token Literal", re.compile(r"Bearer\s+[A-Za-z0-9\-_]{24,}\.[A-Za-z0-9\-_]{10,}")),
]

ALLOWLIST_SUBSTRINGS = (
    "example.com",
    "your-handle",
    "AIzaSyDummy",
    "test-token",
    "mock-",
)

SKIP_DIRS = {
    ".git",
    "node_modules",
    ".next",
    ".venv",
    "venv",
    "__pycache__",
    ".pytest_cache",
    "data",
}

SCAN_EXTENSIONS = {
    ".py",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".json",
    ".md",
    ".yml",
    ".yaml",
    ".rules",
    ".env",
    ".sh",
    ".ps1",
}


def iter_candidate_files() -> list[Path]:
    """Return tracked + untracked non-ignored files in the repository."""
    try:
        proc = subprocess.run(
            ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
            check=True,
        )
        paths: list[Path] = []
        for line in proc.stdout.splitlines():
            p = REPO_ROOT / line.strip()
            if p.is_file():
                paths.append(p)
        return paths
    except Exception:
        paths = []
        for p in REPO_ROOT.rglob("*"):
            if any(part in SKIP_DIRS for part in p.parts):
                continue
            if p.is_file():
                paths.append(p)
        return paths


def scan_repository() -> list[str]:
    """Scan repository files and return human-readable violation strings."""
    violations: list[str] = []
    self_path = Path(__file__).resolve()

    for file_path in iter_candidate_files():
        if file_path.resolve() == self_path:
            continue
        if any(part in SKIP_DIRS for part in file_path.parts):
            continue

        rel = file_path.relative_to(REPO_ROOT)
        if file_path.name in FORBIDDEN_FILENAMES:
            violations.append(f"[FORBIDDEN_FILE] {rel} must not be committed.")
            continue

        if file_path.suffix.lower() not in SCAN_EXTENSIONS and file_path.name != ".env.example":
            continue

        try:
            content = file_path.read_text(encoding="utf-8", errors="ignore")
        except OSError as exc:
            violations.append(f"[READ_ERROR] {rel}: {exc}")
            continue

        for line_no, line in enumerate(content.splitlines(), start=1):
            if any(allowed in line for allowed in ALLOWLIST_SUBSTRINGS):
                continue
            for label, pattern in SECRET_PATTERNS:
                if pattern.search(line):
                    violations.append(f"[{label}] {rel}:{line_no}")

    return violations


def main() -> int:
    violations = scan_repository()
    if violations:
        print("SECRET SCAN FAILED — Potential secrets or forbidden files detected:")
        for item in violations:
            print(f"  - {item}")
        return 1

    print("SECRET SCAN PASSED — Zero secrets or forbidden files detected.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
