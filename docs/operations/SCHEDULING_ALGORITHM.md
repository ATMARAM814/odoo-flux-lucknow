# Smart Scheduling Algorithm

## Hard Constraints
1. **Operating Window**: Entire lesson `[start, end)` must fall within `06:00–20:00` `Asia/Kolkata` on the same calendar date.
2. **Durations**: Scooter `30 min`, Car `45 min`, Refresher `60 min`.
3. **Overlap Rule**: Half-open interval check:
   ```text
   existingStart < newEnd AND existingEnd > newStart
   ```
   Adjacent bookings (e.g. `07:00–07:45` and `07:45–08:30`) do **not** overlap.
4. **Instructor Eligibility**: `status == 'active'`, qualified for `vehicleType`, active shift covering `[start, end)`, no approved leave overlapping `[start, end)`, optional `preferredGender` match.
5. **Vehicle Eligibility**: Retrieved read-only via `FleetAdapter`. Must match `vehicleType`, `dualControl == True` for cars, `status == 'available'`.
6. **Entitlement Guard**: Included `road` lessons cannot be booked when `remaining - reservedFuture <= 0`. System returns `409 ENTITLEMENTS_EXHAUSTED` with extra lesson pricing (`₹450`).

## Concurrency Control
Booking creation, rescheduling, cancellation, completion, and disruption reassignment execute inside a serialized transaction lock (`_booking_lock` + SQLite WAL / PostgreSQL row-level locking on integration). When two requests target the same slot simultaneously, exactly one returns `201` and the other returns `409 BOOKING_CONFLICT` with alternative available combinations.
