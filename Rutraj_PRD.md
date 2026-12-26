# Rutraj | Scheduling, instructors and fleet
FirstGear • Product requirements • 24-hour build • Branch feat/operations • Domain operations

**Your outcome** — A learner can book a valid slot. Staff can handle a sick instructor or broken car, and the system always knows which resource is booked. You alone write bookings and lesson usage. Source coverage: PDF pp. 1–4 and cost/teaching inputs on p. 5.

## Work in this order

### Hours 0–4 | Resource register
- Seed 12 dual-control cars V01–V12, 6 scooters S01–S06 and 10 instructors I01–I10. Store vehicle type, registration, availability, instructor qualifications, hourly rate, shift intervals, leave and instructor preference match. Use morning and evening shifts with editable hours.
- Build /operations/resources for staff. Mark leave, sick days, unavailable vehicles and maintenance windows. Own instructors, shifts, leave, vehicles, bookings, service logs, breakdowns, fuel entries and fines.
- Load Atharv's learner and enrollment fixtures. Return the lesson list and availability APIs early. Let trial learners book before enrollment.

### Hours 4–10 | Booking engine and timetable
- Build /operations/calendar for staff and /operations/my-lessons for learners. A date list with available slots is sufficient. Filter by vehicle type, shift, leave, instructor preference, pickup and availability. Show the next available times if full. Show pickup details to the assigned instructor.
- Fit the whole lesson in 06:00–20:00. Scooter 30 min, car 45 min, refresher 60 min. Track theory and simulator sessions separately. Allow an RTO reservation for the practised car requested by Shantanu.
- Prevent overlapping active reservations for vehicle, instructor and learner. Two intervals overlap when existing.start < new.end and existing.end > new.start. Check inside a transaction with resource locks or database exclusion constraints. Revalidate on reschedule and preserve the old slot if the move fails.
- Allow self-booking and moving only one's own lessons. Staff can manage all. Queue a reminder for the previous day through Shantanu's alert endpoint. Replace obsolete reminders on a move. If a request conflicts, return 409 and show alternatives.

### Hours 10–14 | Lesson usage
- Track booked, completed, cancelled, late_cancelled and needs_rebooking. Remaining = package size minus completed included road lessons minus learner late cancellations. Future bookings reserve unused credits. Never let the same credit be reserved twice.
- Less than 180 minutes before start consumes one credit. Exactly 180 minutes does not. School breakdown or sick leave never consumes a credit. For a late learner move, show the proposed policy and require confirmation before consuming the original credit.
- Instructor completion records actual teaching minutes, driver and vehicle. Retry safely. Expose completed extra lessons at the configured price (example ₹450) and refreshers at ₹700. Ask before creating paid extras. Atharv handles the invoice.

### Hours 14–20 | Fleet and disruptions
- Build /operations/fleet/:id with papers, insurance expiry, next service, fuel and service expenses, breakdown count and history. Queue reminders before due dates. Allow staff to record repair completion and restore availability.
- On breakdown, block the vehicle immediately. Alert mechanic or responsible staff. Find affected future bookings, reassign to a free compatible vehicle after checking again, and alert each learner. If none is free, preserve the learner in a rebooking queue. Use the same approach for a sick instructor. Flag practised-car conflicts for staff approval.
- Match a fine by registration and timestamp against actual driving records. Show learner, instructor and recorded driver. Flag unknown or ambiguous cases for review. Preserve historical assignments when replacing a vehicle.
- Hours 20–24: test concurrency and rehearse the breakdown with the others.

## Acceptance checks
- [ ] Simulate 15 requests at 07:00 with I01 sick and V03 unavailable. No instructor or car overlaps. Unserved learners see alternatives.
- [ ] Two simultaneous saves for V07 yield one success and one 409. A 07:45 start after a 07:00–07:45 lesson works. A 19:30 car lesson fails.
- [ ] Cancel separate 07:00 lessons at 04:00 and 04:01. Only the second uses credit.
- [ ] Break V07 at 06:15. B12 moves to V02 once, Rahul is informed and no credit is lost. Repeat with all cars busy to test the queue.
- [ ] Complete B12 twice. Only 12 credits used, 8 left and 45 new teaching minutes. Simulator activity leaves road count unchanged.
- [ ] A fine matches the recorded driver. A fine outside lesson hours remains unresolved.

**Start independently** — Mock Atharv's learner and enrollment responses. Store alerts in a local test log until the shared alert route is ready. Do not implement payment, skill ratings or licence eligibility.
## Shared integration agreement • FirstGear Pune • v1

All three PRDs include this same agreement. Each person builds their screens, server rules, storage, seed data and tests. The PDF specifies outcomes. The stack, folders, demo policies, priorities and time estimates below are team proposals. Confirm organizer rules first. If Odoo is mandatory, map the three domains to separate add-ons with a common base and keep these boundaries.

### First 30 minutes

- Agree on one runtime and one repo. Suggested if free choice: React + Vite, FastAPI and PostgreSQL. One backend, one database, one frontend. Use /api/v1 as the prefix for all endpoints below.
- Shantanu commits a small runnable base on main with login context, three empty route groups, database connection, sample environment, dependency locks, run commands and shared layout. He alone edits root config, startup, global styles, shared auth, navigation and deployment. Keep the shell usable with any module absent. Atharv and Rutraj immediately build their local fixtures and page layouts in their own folders.
- After the base commit, branch from the same main. Each owns web/src/features/<domain>/ including its routes, server/features/<domain>/ including router and migrations, and tests/<domain>/. Domains are office, operations and learning. Prefix tables and migration files with your domain. Use local CSS. Request new global packages through Shantanu.
- Use one signed-in user context with userId, role and nullable learnerId or instructorId. Roles are admin, staff, instructor, learner, parent and mechanic. Authorize on the server. Parent access requires a verified link to the learner. Use fake documents and demo accounts only.
- Build a local adapter per dependency with mock and real implementations. Start with fixtures. Switch using MOCK_PEERS=false during integration. Show a visible error if live data fails. Never silently fall back to fake data.

### Shared data and API contract

Use string IDs, camelCase JSON, integer paise (₹450 = 45000), ISO timestamps with offset and Asia/Kolkata calendar dates. Use [start,end) so adjacent bookings work. GET returns an object or an array directly. POST returns the saved record. Errors use {code,message} with 403 for access, 409 for conflicts and 422 for invalid data. Send a stable Idempotency-Key on retried writes. Only the owning module updates a record. Pass IDs between modules and avoid cross-module database migrations.

| Owner | Interface | Required fields or behaviour |
|---|---|---|
| Atharv | GET /office/learners/{id} | id, name, phone, pickup, preference, documentStatus, hasLL, linkedParentUserIds |
| Atharv | GET /office/enrollments/{id} | id, learnerId, courseCode, vehicleType, includedLessons, durationMin, simulatorCount, extraPricePaise, status |
| Atharv | GET /office/enrollments?learnerId= | Same shape as above, as a list |
| Rutraj | GET /operations/slots?date=&vehicleType=&durationMin= | Array of start, end, vehicleId, instructorId. Apply optional instructor preference and vehicleId. Recheck on save. |
| Rutraj | POST /operations/bookings | learnerId, enrollmentId (nullable for trial), kind, start, end, vehicleId, instructorId, pickup. Return lesson record. For RTO use the practised vehicle and display any conflict. |
| Rutraj | GET /operations/lessons?learnerId= | Filter also by enrollmentId, from, to or instructorId. Return id, learnerId, enrollmentId, kind, start, end, status, vehicleId, instructorId, actualMinutes, consumed, chargePaise. |
| Rutraj | POST /operations/lessons/{id}/complete | actualMinutes, driverId. Assigned instructor or staff only. Repeated calls return same completion. |
| Rutraj | GET /operations/fleet-costs?from=&to= | Array of vehicleId, fuelPaise, servicePaise, otherPaise, breakdownCount |
| Rutraj | GET /operations/instructors | Array of id, name, hourlyRatePaise |
| Shantanu | GET /learning/summary/{learnerId} | skills, mockBestPercent, ready, licenceStage, nextTestDate |
| Shantanu | GET /learning/attempts?from=&to= | Array of learnerId, attemptNo, testDate, result for driving tests |
| Shantanu | POST /learning/alerts | recipientUserId or learnerId, dedupeKey, text, dueAt. Store once. GET /learning/alerts returns current user's due alerts. |

Booking kinds: trial, road, theory, simulator, extra, refresher, rto. Statuses: booked, completed, cancelled, late_cancelled, needs_rebooking. Only completed and learner late-cancelled included road lessons consume a package credit. Reserve future bookings separately. Never bill again for included road lessons. Suggested demo policy: bill completed extras and refreshers once by lesson ID. Use live reads for reports and a manual sync button for charges. No message broker required.

### Shared sample records for independent work

Use the same IDs in every fixture. D is the next demo morning. Generate dates relative to the demo, including past history. These are synthetic test records.

- L01 Rahul, E01 CAR_PLUS, active, 20 × 45 min, 4 simulator sessions, home pickup, ₹10,500 package, ₹5,250 received. Parent P01 linked. 11 completed road lessons. B12 booked for D at 07:00–07:45 with I02 and V07. V02 free. After completion, 12 used and 8 left. Instructor hourly rate ₹200. One 45-minute lesson earns ₹150.
- L02 Priya, E02 TWO, active, 10 × 30 min, prefers a woman instructor. I03 matches, S01 is a scooter. L03 is a trial enquiry without enrollment. I01 is sick. V03 is in service.
- L01 has weak reverse parking and an LL issued 35 days before D. First driving test pending. For failure and resit tests, use a separate fixture. Provide empty, error and conflict responses too.

### Merge and demo checklist

1. Hour 4: merge the shell and three empty page groups. Verify all three domains open from one login. Share one sample response per API. Agree on changes in writing before changing any field.
2. Hour 10: merge working slices through short pull requests. Test real L01 enrollment → B12 booking → instructor sees lesson. Use no mock writes in this test.
3. Hour 16: replace remaining peer mocks. Break V07, move B12 to V02, notify Rahul, complete once, save feedback, verify 8 left and ₹150 incremental pay. Retry completion to prove no duplicates.
4. Hour 20: feature freeze. Run migrations and seeds on a fresh database in office, operations, learning order. Run tests, verify all roles, refresh pages and check persistence. Each owner fixes their own failures. Shantanu coordinates integration.
5. Hours 22–24: keep a working local build, resettable synthetic data and backup screenshots. Rehearse a three-minute demo. Atharv opens the learner and payment, Rutraj handles the breakdown, Shantanu records feedback and reserves the test car, Atharv closes with the owner report.

Each pull request includes start instructions, seed command, changed routes, a passing test and a screenshot. Merge small changes throughout. Never overwrite another person's directory. Prioritize the connected demo before optional polish.
