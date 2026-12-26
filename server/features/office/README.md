# FirstGear — Office Module (`feat/office-v2`)

Owner: **Atharv**  
Domain: `office`  
API prefix: `/api/v1/office`

## Implemented Modules
1. **Enquiry & CRM Management** (`/enquiries`) — phone/walk-in/WhatsApp, duplicate mobile warning (without merging siblings), stages, follow-ups, trial booking handoff, conversion reusing learner ID.
2. **Student Management** (`/learners`) — searchable directory, tabbed profile (Profile & Parent Link, Documents & Signature, Enrollments, Lesson History, Progress & Licence, Account, Activity), strict parent/learner RBAC isolation.
3. **Course Management** (`/courses`) — seeded PDF courses (`TWO` ₹3,500, `CAR` ₹7,500, `CAR_PLUS` ₹10,500, `REFRESH` ₹700/lesson), admin editing, configurable extra lesson pricing.
4. **Enrollment Management** (`/enrollments`) — immutable course snapshots (price, lessons, duration, inclusions), payment plans, `REFRESH` existing-licence check.
5. **Document Management & Digital Signatures** (`/learners/{id}/documents`, `/signature`) — secure uploads, verification rollup, RBAC-protected file downloads, mobile-friendly HTML5 canvas signature pad.
6. **Billing & Payments** (`/invoices`, `/balance`, `/charges/sync`) — integer paise, configurable GST (inclusive/exclusive), separate government pass-through fees, partial payments, `Idempotency-Key` protection, duplicate licence-fee prevention on `CAR_PLUS`, idempotent extra/refresher charge sync, printable invoices & receipts.
7. **Instructor Payroll** (`/payroll`) — completed actual teaching minutes × hourly rate / 60, excludes cancellations & non-teaching RTO slots, CSV export.
8. **Business Analytics & Owner Dashboard** (`/reports/owner`) — today/week/month/custom filters, conversion rate, first-attempt pass rate, school billed vs collected vs govt pass-throughs, fleet costs & breakdown counts, unpaid learners, CSV export & print view.

## Run Locally (Standalone Dev Mode)

### 1. Backend (FastAPI)
```powershell
.\.venv\Scripts\uvicorn server.features.office.dev_app:app --reload --port 8000
```
- API Docs: http://127.0.0.1:8000/docs
- Uses SQLite (`office_dev.db`) by default when `DATABASE_URL` is unset.
- For **PostgreSQL**, set:
  ```powershell
  $env:DATABASE_URL = "postgresql+psycopg://postgres:postgres@localhost:5432/firstgear"
  ```
- Alembic migration: `server/features/office/migrations/001_office_initial.py`

### 2. Frontend (React + Vite)
```powershell
Set-Location web
npm run dev
```
- UI: http://localhost:5173
- Use the **Demo Role** selector in the top-right bar to test `admin`, `staff`, `parent (P01)`, `learner (L01/L02)`, and `mechanic` RBAC isolation.

### 3. Automated Tests
```powershell
.\.venv\Scripts\pytest tests/office -v
```

## Peer Integration (`MOCK_PEERS`)
- `MOCK_PEERS=true` (default): Uses deterministic synthetic fixtures (`L01`, `L02`, `L03`, `I01–I05`, `V01/V02/V03/V07/S01`, `B12`, `EX01`, `RF01`, `CXL01`, `RTO01`) from `adapters/mock_peers.py`.
- `MOCK_PEERS=false`: Calls live HTTP endpoints at `OPERATIONS_API_BASE` and `LEARNING_API_BASE`. Never silently falls back to mock data.

## Stable Shared Integration APIs
- `GET /api/v1/office/learners`
- `GET /api/v1/office/learners/{id}`
- `GET /api/v1/office/enrollments/{id}`
- `GET /api/v1/office/enrollments?learnerId=`
- `GET /api/v1/office/balance?enrollmentId=`
- `GET /api/v1/office/parent-links?parentUserId=`
- `POST /api/v1/office/charges/sync`
