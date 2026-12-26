# Operations API Documentation (`/api/v1/operations`)

All JSON uses `camelCase`, string IDs, integer paise (`₹450` = `45000`), ISO timestamps with offset (`+05:30`), and `{ "code", "message" }` errors.

| Method | Path | Roles | Description |
|---|---|---|---|
| GET | `/meta` | Public | Demo date, operating hours, durations, car/scooter skill catalogs |
| GET | `/instructors` | Auth | List instructors with workload, shifts, and active leaves |
| POST/PATCH | `/instructors`, `/instructors/{id}` | admin, staff | Create/update instructor profile |
| PUT | `/instructors/{id}/shifts` | admin, staff | Replace weekly morning/evening shifts |
| POST | `/instructors/{id}/leaves` | admin, staff, instructor | Record leave & optionally auto-reassign affected lessons |
| GET | `/slots` | Auth | Find conflict-free `(start, end, vehicleId, instructorId)` slots |
| POST | `/bookings` | admin, staff, learner | Create booking with `Idempotency-Key` support |
| GET | `/lessons` | Auth (scoped) | Filter by learner, enrollment, instructor, vehicle, kind, status, date |
| PATCH | `/lessons/{id}/reschedule` | admin, staff, learner | Revalidate & reschedule; preserves old slot on conflict |
| POST | `/lessons/{id}/cancel` | admin, staff, learner | Enforces 180-minute credit policy |
| POST | `/lessons/{id}/complete` | admin, staff, assigned instructor | Idempotent completion + billing sync for extras/refreshers |
| GET | `/usage` | Auth (scoped) | Included, completed, late-cancelled, consumed, reserved, remaining, simulator/theory |
| POST | `/lessons/{id}/feedback` | admin, staff, assigned instructor | Upsert practical feedback & skill ratings |
| GET | `/progress/{learnerId}` | Auth (scoped + linked parent) | Dashboard data, Recharts trend, handover summary, school readiness disclaimer |
| POST | `/disruptions/reassign` | admin, staff, mechanic | Idempotent breakdown / sick-instructor reassignment |
| GET | `/driver-lookup` | admin, staff, mechanic, instructor | Returns `matched`, `unresolved`, or `ambiguous` for fine attribution |
