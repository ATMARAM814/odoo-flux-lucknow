# FirstGear — Driving School Management System

Unified ERP built for the Odoo Hackathon (`branch: feat/support-v2`).

## Branch & Ownership
- **Shantanu (`feat/support-v2`)**: Shared foundation + all 11 Support/Fleet/Licence/Testing/Notifications modules.
- **Atharv (`feat/office-v2`)**: Placeholder route & router at `/office` (`/api/v1/office`).
- **Rutraj (`feat/operations-v2`)**: Placeholder route & router at `/operations` (`/api/v1/operations`).

## Stack
- **Frontend**: React 18, Vite, TypeScript, Tailwind CSS, Lucide Icons, Recharts
- **Backend**: Python FastAPI, SQLAlchemy 2, Alembic, PyJWT, Pydantic v2
- **Database**: PostgreSQL via `DATABASE_URL` (falls back to SQLite locally for zero-setup dev/testing)
- **Conventions**: `/api/v1`, `camelCase` JSON, string IDs, integer paise, ISO timestamps (`Asia/Kolkata`), `{code, message}` errors (`403`/`409`/`422`), `Idempotency-Key` on retried writes.

## Quick Start

### 1. Environment
```powershell
Copy-Item .env.example .env
```
By default `MOCK_PEERS=true` enables deterministic mock adapters for Atharv (`office`) and Rutraj (`operations`). Set `MOCK_PEERS=false` and configure `OFFICE_API_URL` / `OPERATIONS_API_URL` during live integration.

### 2. Backend (FastAPI)
```powershell
cd server
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
API docs: `http://localhost:8000/docs`

### 3. Frontend (React + Vite)
```powershell
cd web
npm run dev
```
Open: `http://localhost:5173`

### 4. Automated Tests
```powershell
cd server
.\.venv\Scripts\python.exe -m pytest -v
```

## Synthetic Demo Accounts (password: `password123`)
| Role | Email | Notes |
|---|---|---|
| Admin | `admin@firstgear.in` | Full access |
| Office Staff | `staff@firstgear.in` | Operations & licence management |
| Instructor | `instructor@firstgear.in` | Ramesh Joshi (`I02`) |
| Student | `rahul@firstgear.in` | Rahul Sharma (`L01`) |
| Student | `priya@firstgear.in` | Priya Nair (`L02`) |
| Parent | `parent@firstgear.in` | Suresh Sharma (`P01`, linked to `L01`) |
| Maintenance Staff | `mechanic@firstgear.in` | Manoj Patil |

## Support Integration APIs (`/api/v1/support`)
- `GET /vehicles`, `GET /vehicles/available`, `GET /vehicles/stats`, `GET /vehicles/{id}`
- `GET/POST/PATCH /documents`, `POST /documents/upload`, `GET /documents/{id}/file`
- `GET/POST/PATCH /maintenance`
- `GET/POST /fuel-logs`, `GET /fleet-costs`, `GET /fleet-costs/monthly`
- `GET/POST /breakdowns`, `GET /breakdowns/stats`, `PATCH /breakdowns/{id}`
- `GET/POST/PATCH /fines`
- `GET/POST/PATCH /licences`, `GET /licences/{learnerId}`
- `GET /attempts`, `GET /rto-tests`, `POST /rto-tests/schedule`, `PATCH /rto-tests/{id}/result`, `POST /reviews`
- `GET /mock-tests/questions`, `POST /mock-tests/submit`, `GET /mock-tests/attempts/{learnerId}`
- `GET /readiness`, `PATCH /readiness/threshold`, `GET /summary/{learnerId}`
- `GET /alerts`, `GET /alerts/unread-count`, `POST /alerts`, `PATCH /alerts/{id}/read`, `POST /alerts/mark-all-read`, `DELETE /alerts/{dedupeKey}`

## Disclaimers
- Synthetic vehicle documents and demo accounts only.
- Practice mock tests are **not** official government exams.
- Licence tracker assists with workflow tracking and does **not** issue government driving licences or connect to unauthorized live government APIs.
