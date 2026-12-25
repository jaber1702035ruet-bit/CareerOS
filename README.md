# CareerOS — Global Engineering Job & 2027 Graduate Scholarship Mission Control

**CareerOS** is a safety-guarded, dual-track career command center unifying international mechanical/manufacturing engineering job applications and 2027 funded graduate/PhD scholarship outreach.

---

## Core Architecture

- **Frontend (`frontend/`):** Next.js 15+ (App Router), React, TypeScript (`strict: true`), Tailwind CSS, Lucide Icons, Recharts. Includes a separate auth-free public route at `/portfolio`.
- **Backend & Deterministic Engine (`backend/`):** Python 3.11+ / 3.12 FastAPI, Pydantic v2, SQLite local fallback + Cloud Firestore adapter, CLI runner, and `pytest` verification suite.
- **Public Showcase Data (`content/portfolio.json`):** Recruiter-ready case studies and technical skills matrix isolated from private pipeline records.
- **External Adapters (`--dry-run` Supported):**
  - Google Sheets Sync Adapter (`Corporate` & `2027 Scholarship` trackers)
  - Gmail Metadata Adapter (read-only deduplication + 24h send counter)
  - `n8n` Outbound Webhook Bridge (gated by Duplicate Radar, Visa Filter, Email Linter, Attachment Checklist, and 400/24h Quota Hard Lock)

---

## Quick Start (Windows PowerShell)

### 1. Configure Environment Variables
```powershell
Copy-Item .env.example .env
Copy-Item .env.example frontend\.env.local
```
Update `PROFILE_LINKEDIN_URL` and `NEXT_PUBLIC_PROFILE_LINKEDIN_URL` in your local `.env` files if you want your custom LinkedIn URL enforced by the Email Craft Linter. Keep `DEMO_MODE=true` for fictional seed data, or set `DEMO_MODE=false` for a clean production slate.

### 2. Start the Python Backend (`http://127.0.0.1:8000`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn careeros.main:app --reload --host 127.0.0.1 --port 8000
```

### 3. Start the Next.js Frontend (`http://127.0.0.1:3000`)
Open a second PowerShell terminal:
```powershell
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:3000` for Mission Control and `http://127.0.0.1:3000/portfolio` for the public engineering showcase.

---

## Quick Start (macOS / Linux)

```bash
cp .env.example .env
cp .env.example frontend/.env.local

# Terminal 1 — Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python3 -m uvicorn careeros.main:app --reload --host 127.0.0.1 --port 8000

# Terminal 2 — Frontend
cd frontend
npm install
npm run dev
```

---

## CLI Usage & CI/CD Automation (`--dry-run`)

The deterministic rules engine can run standalone without starting the HTTP server:

```bash
cd backend
# Check rolling 24-hour quota status in dry-run mode
python3 -m careeros.cli quota-status --dry-run

# Evaluate Visa & Europass eligibility
python3 -m careeros.cli check-visa --country "Poland" --jd "Manufacturing Engineer role"
python3 -m careeros.cli check-visa --country "Germany" --jd "Please submit Europass CV"

# Lint an email body from file
python3 -m careeros.cli lint-email --track corporate --file path/to/draft.txt

# Simulate Google Sheets + Gmail metadata sync
python3 -m careeros.cli sync --dry-run
```

---

## Verification & Quality Gates

Run all verification checks from the repository root:

```bash
# 1. Backend deterministic engine & API tests
cd backend && pytest -v

# 2. Frontend strict TypeScript check & production build
cd frontend && npx tsc --noEmit && npm run build

# 3. Zero-secret pre-commit scan
python3 scripts/secret_scan.py
```

---

## Deployment Notes (Render + Vercel + Firebase Spark)

- **Backend (Render Free Blueprint via `render.yaml`):**
  1. In Render, choose **New → Blueprint** and connect `jaber1702035ruet-bit/CareerOS`.
  2. Render uses `render.yaml` (`rootDir: backend`, `pip install -r requirements.txt`, `uvicorn careeros.main:app --host 0.0.0.0 --port $PORT`, `healthCheckPath: /health`).
  3. Set `ALLOWED_ORIGINS` to your Vercel URL (no trailing slash), `AUTH_MODE=firebase`, `STORAGE_BACKEND=firestore`, and paste your Firebase credentials into `FIREBASE_SERVICE_ACCOUNT_JSON`.
- **Frontend (Vercel Hobby):**
  1. Import `jaber1702035ruet-bit/CareerOS` into Vercel with **Root Directory = `frontend`**.
  2. Set `NEXT_PUBLIC_API_URL` to your Render `https://*.onrender.com` URL along with `NEXT_PUBLIC_AUTH_MODE=firebase`, `NEXT_PUBLIC_ALLOWED_OWNER_EMAIL`, `NEXT_PUBLIC_PROFILE_LINKEDIN_URL`, and `NEXT_PUBLIC_FIREBASE_*`.
- **Firebase Rules:** Update `owner@example.com` in `firestore.rules` before deploying (`firebase deploy --only firestore`).