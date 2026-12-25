# CareerOS Repository Rules (`AGENTS.md`)

All agents and subagents operating inside this repository must strictly follow these conventions.

---

## 1. Repository Structure
- `frontend/`: Next.js 15+ (App Router), React, TypeScript (`strict: true`), Tailwind CSS, Lucide Icons, Recharts.
- `backend/`: Python 3.12+ (compatible with 3.11+) FastAPI, Pydantic v2, SQLite fallback + optional Firestore adapter, and `pytest`.
- `content/portfolio.json`: Public-only engineering portfolio showcase data for `/portfolio` (must never contain private job targets, emails, or tracker notes).
- `scripts/`: Security checks (`secret_scan.py`) and local automation utilities.

---

## 2. Coding & Typing Standards

### TypeScript (`frontend/`)
- `"strict": true` in `tsconfig.json`. Zero `any`, zero `@ts-ignore`, zero unhandled promise rejections.
- Explicitly type all API responses, props, and state models in `frontend/src/types/`.
- Never call private tracker APIs (`/api/v1/targets`, `/api/v1/drafts`, `/api/v1/quota`, `/api/v1/interviews`) from `/portfolio` or public components.
- Keep environment configuration strictly in `NEXT_PUBLIC_*` variables for non-secret client config and server-only env vars for backend secrets.

### Python (`backend/`)
- Require full type annotations on all functions, Pydantic v2 models (`BaseModel` with `ConfigDict`), and return types.
- Keep deterministic rule engines (`duplicate_radar.py`, `visa_filter.py`, `email_linter.py`, `quota_guard.py`, `followup_engine.py`) pure and cleanly decoupled from HTTP/FastAPI transport so they run seamlessly via `pytest` and CLI.
- All timestamps must be timezone-aware UTC ISO-8601 (`datetime.now(timezone.utc)`).
- Never mutate `send_logs` entries; treat send history as append-only for rolling 24-hour quota integrity.

---

## 3. Security & Zero-Secret-Commit Rules
1. **Never commit secrets or PII:** Never hardcode API keys, OAuth client secrets, service account JSON files, Google Sheet IDs, `n8n` webhook URLs with tokens, or personal email addresses in committed source files.
2. **Environment Isolation:** Keep real credentials exclusively in `.env` / `.env.local` (gitignored). Provide safe placeholders in `.env.example`.
3. **Demo Data Isolation:** Demo fixtures must set `demo_record=True`, use clearly fictional companies/professors (e.g., *Nordic Precision Dynamics GmbH*, *Prof. Henrik Lindqvist*), and only appear when `DEMO_MODE=true`.
4. **Pre-Commit Secret Scan:** Run `python3 scripts/secret_scan.py` before committing or declaring any milestone done.

---

## 4. Verification & Test Commands

Run all checks from repository root `/home/antigravity/jaber1702035ruet-bit/CareerOS`:

- **Backend tests (`pytest`):**
  ```bash
  cd backend && pytest -v
  ```
- **Frontend typecheck & production build:**
  ```bash
  cd frontend && npx tsc --noEmit && npm run build
  ```
- **Secret scan:**
  ```bash
  python3 scripts/secret_scan.py
  ```
- **CLI dry-run smoke check:**
  ```bash
  cd backend && python3 -m careeros.cli quota-status --dry-run
  ```
