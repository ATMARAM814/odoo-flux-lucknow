# FirstGear Operations — Architecture & Database Design

## Folder Ownership
- `server/app/features/operations/` — models, schemas, peer adapters, seed, scheduler, service, router
- `server/migrations/versions/0001_operations_initial.py` — `ops_*` tables only
- `server/tests/operations/` — automated pytest test suites
- `web/src/features/operations/` — all operations pages, API client, types, router
- Minimal swappable dev shell: `server/app/core/`, `server/app/main.py`, `web/src/shared/`, `web/src/App.tsx`

## Database Tables (`ops_*` prefix)
No student, vehicle, payment, or licence tables are duplicated.

- `ops_instructors` — trainer profile, gender, qualifications, vehicle types, hourly rate (paise), status
- `ops_instructor_shifts` — weekly Mon–Sun morning (`06:00–13:00`) / evening (`13:00–20:00`) shifts
- `ops_instructor_leaves` — sick/planned leave intervals
- `ops_lessons` — single authoritative booking & lesson record
- `ops_lesson_assignment_history` — immutable audit trail of creates, reschedules, reassignments, cancellations, completions
- `ops_lesson_feedback` — unique per lesson, strengths/weaknesses/mistakes/next focus
- `ops_skill_ratings` — per-skill 1–5 rating rows linked to feedback & lesson
- `ops_disruption_events` — idempotency-keyed disruption records and reassignment summaries
- `ops_idempotency_records` — idempotent POST response store
