# Shantanu | Learning, licence workflow and integration
FirstGear • Product requirements • 24-hour build • Branch feat/learning • Domain learning

**Your outcome** — A replacement instructor sees the learner's weak skills, a parent sees progress and staff can arrange a valid test with the practised car. You also maintain the small shared application shell. Source coverage: PDF pp. 2–4 and first-attempt results on p. 5.

## Work in this order

### First 30 minutes and hours 1–4 | Shared base and alerts
- Push the runnable base described in the appendix first. Add feature placeholders and setup instructions. Publish one working demo login per role and shared style tokens. Keep registration simple with seeded accounts. Protect private APIs on the server. You own global files and deployment, while each teammate connects their own routes.
- Build /learning/alerts for due reminders. Store recipient, dueAt, text, dedupeKey, read state and source ID. Upsert scheduled alerts by stable key. Support cancellation by key for moved or cancelled bookings. Deliver immediate in-app notices and test date-based alerts with a controllable demo clock. Expose the API early.
- Own accounts, alerts, feedback, skill ratings, questions, attempts, licence cases, driving test results and reviews. Atharv owns documents. Rutraj owns bookings.

### Hours 4–9 | Instructor and parent experience
- /learning/today loads assigned lessons. On a phone, select a lesson, topics practised, scores, notes, actual minutes, driver and next practice focus. Seed steering, clutch, braking, gear changes, reverse parking and hill start. Hide irrelevant skills for scooters.
- Save feedback as a draft keyed by lesson ID. Call Rutraj's completion endpoint and publish once successful. If the call fails, retain the draft and offer retry. Prevent duplicate feedback when the instructor taps twice.
- /learning/progress/:learnerId shows lesson history, latest skill scores, weak areas and instructor comments. Allow instructor handover and a linked parent's read-only view. Restrict learner and parent access to their own linked record. Display road count from Rutraj and theory/simulator activity separately.

### Hours 9–13 | Mobile practice tests
- Build /learning/mock-test with road signs and traffic rules, selectable answers, submit, score, corrections and retry. Seed a small reviewed question bank. Save each attempt and show best and recent results.
- Add a staff readiness list filterable by upcoming test. For a demo, mark theory readiness at 80% on the latest quiz and label this as a configurable school rule. Keep practical feedback and official results separate. Test multiple learners.

### Hours 13–19 | Licence tracker
- /learning/licences displays missing documents from Atharv, LL application, LL test, LL issued, eligible, test scheduled and passed or failed. LL means learner's licence. Handle existing LL holders. Keep issue date, expiry, appointment, practised car and attempt history.
- Apply the brief's rules using calendar dates. Earliest driving test = issue date + 30 days. Expiry = issue date + 6 calendar months. Use the recorded expiry when available. Flag imminent expiry, expired cases and missed appointments. Demo reminders at 30 and 7 days are proposed settings. Route ambiguous expiry-day cases to staff.
- Pick the practised vehicle from completed lessons and request an RTO booking through Rutraj. Save confirmation only after a successful reservation. For a conflict show alternate times for that car. Staff enter the external RTO reference manually. No live government integration assumed.
- Failed result creates a follow-up for extra practice and a new test date. Link to Rutraj's paid lesson flow. Preserve the previous result. Passed result prompts a review and a suitable follow-on course. Report attempt number, date and result to Atharv.
- Hours 19–24: connect the real APIs, verify seeded roles, test the fresh install and coordinate the demo. Avoid spending integration time on decorative charts.

## Acceptance checks
- [ ] Replacement instructor sees weak parking after B12. P01 can see L01, cannot edit feedback or see L02. Refresh preserves notes.
- [ ] Simulate a failed completion call, then retry. One feedback record and one completion remain.
- [ ] Quiz scores of 7/10 and 8/10 update readiness and both attempts remain visible.
- [ ] LL issued 1 January 2026 gives 31 January eligibility and 1 July expiry under the brief. Reject 30 January and dates after expiry. A moved appointment has one current reminder.
- [ ] A busy practised car prevents false confirmation. A failed first test followed by a pass remains a second-attempt pass in reports.
- [ ] An incoming V07 breakdown alert is visible once. Other learners cannot read Rahul's alerts.

**Start independently** — Mock the learner, document status, B12, prior driving history and an RTO booking conflict. Complete and retry locally before switching to live adapters.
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
