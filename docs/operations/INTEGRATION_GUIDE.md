# Team Integration Guide (`feat/operations-v2`)

## Switching from Mock Peers to Live APIs
Set in `.env`:
```env
MOCK_PEERS=false
OFFICE_API_BASE_URL=http://localhost:8000/api/v1/office
FLEET_API_BASE_URL=http://localhost:8000/api/v1/support
NOTIFICATIONS_API_BASE_URL=http://localhost:8000/api/v1/support
```
Live calls never silently fall back to mock data — failures surface visibly as `502 PEER_*_UNAVAILABLE`.

## Required Peer Contracts
- **Atharv (`office`)**: `GET /learners/{id}`, `GET /learners`, `GET /enrollments/{id}`, `GET /enrollments?learnerId=`, `POST /billing/sync-lesson`
- **Shantanu (`support`)**: `GET /vehicles`, `GET /vehicles/{id}`, `POST /alerts`, `DELETE /alerts/{dedupeKey}`

## PostgreSQL Setup
Set `DATABASE_URL=postgresql+psycopg2://user:pass@localhost:5432/firstgear` and run:
```powershell
cd server
alembic upgrade head
```
