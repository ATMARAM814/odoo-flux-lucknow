import { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, MapPin } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { formatINR, formatTimeRange, labelize, studentApi } from '../studentApi';
import type { Enrollment, Learner } from '../../office/types';
import type { SlotItem, UsageSummary } from '../../operations/types';

export function StudentBookLessonPage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';

  const [profile, setProfile] = useState<Learner | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [usage, setUsage] = useState<UsageSummary | null>(null);

  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [kind, setKind] = useState('road');
  const [preferredGender, setPreferredGender] = useState('');
  const [pickup, setPickup] = useState('');
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [bookingSlot, setBookingSlot] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!learnerId) return;
    Promise.allSettled([
      studentApi.getProfile(learnerId),
      studentApi.getEnrollments(learnerId),
      studentApi.getUsage(learnerId),
    ]).then(([p, e, u]) => {
      if (p.status === 'fulfilled') {
        setProfile(p.value);
        setPickup(p.value.pickupLocation || '');
        if (p.value.instructorPreference === 'woman') setPreferredGender('female');
      }
      if (e.status === 'fulfilled') {
        const active = e.value.find((x) => x.status === 'active') || e.value[0] || null;
        setEnrollment(active);
        if (active?.courseCode === 'REFRESH') setKind('refresher');
      }
      if (u.status === 'fulfilled') {
        setUsage(u.value);
        if (u.value.remaining <= 0 && u.value.totalIncluded > 0) setKind('extra');
      }
    });
  }, [learnerId]);

  const vehicleType = enrollment?.vehicleType || profile?.preferredVehicleType || 'car';
  const durationMin = kind === 'refresher' ? 60 : vehicleType === 'scooter' ? 30 : 45;
  const chargePreviewPaise =
    kind === 'extra'
      ? enrollment?.extraPricePaise ?? 45000
      : kind === 'refresher'
      ? enrollment?.pricePaise ?? 70000
      : 0;

  const loadSlots = async () => {
    if (!date) return;
    setLoadingSlots(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await studentApi.getSlots({
        date,
        vehicleType,
        durationMin,
        kind,
        preferredGender: preferredGender || undefined,
        learnerId,
      });
      setSlots(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err.message);
      setSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  };

  useEffect(() => {
    if (learnerId && date) loadSlots();
  }, [date, kind, preferredGender, vehicleType]);

  const handleBook = async (slot: SlotItem) => {
    const key = `${slot.start}-${slot.vehicleId}-${slot.instructorId}`;
    setBookingSlot(key);
    setError(null);
    setSuccess(null);
    try {
      const created = await studentApi.createBooking(
        {
          learnerId,
          enrollmentId: enrollment?.id || null,
          kind,
          start: slot.start,
          end: slot.end,
          vehicleId: slot.vehicleId,
          instructorId: slot.instructorId,
          pickup: pickup || null,
        },
        `student-book-${learnerId}-${Date.now()}`,
      );
      setSuccess(
        `Booking confirmed (${created.id}) for ${formatTimeRange(created.start, created.end)} with instructor ${created.instructorId} and vehicle ${created.vehicleId}.`,
      );
      loadSlots();
      studentApi.getUsage(learnerId).then(setUsage).catch(() => {});
    } catch (err: any) {
      setError(err.message || 'Slot is no longer available. Please choose another time.');
      loadSlots();
    } finally {
      setBookingSlot(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900 dark:text-white">Book a Lesson</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Live availability from 6:00 AM to 8:00 PM ({vehicleType === 'scooter' ? 'Scooter · 30 min' : 'Dual-Control Car · 45 min'}).
          {usage && usage.totalIncluded > 0 && ` Remaining included credits: ${usage.remaining}.`}
        </p>
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {success && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Booking Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Select Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Lesson Type</label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            >
              <option value="road">Regular Practical Lesson</option>
              <option value="extra">Extra Paid Lesson</option>
              <option value="simulator">Simulator Session</option>
              <option value="theory">Theory / Road Signs Class</option>
              <option value="refresher">Refresher Lesson (60 min)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Instructor Preference</label>
            <select
              value={preferredGender}
              onChange={(e) => setPreferredGender(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            >
              <option value="">Any Available</option>
              <option value="female">Woman Instructor</option>
              <option value="male">Male Instructor</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              <MapPin className="mr-1 inline h-3 w-3" /> Pickup Location
            </label>
            <input
              value={pickup}
              onChange={(e) => setPickup(e.target.value)}
              placeholder="Home pickup address"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
          </div>
        </div>

        {/* Charge Preview */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-4 py-2.5 text-xs dark:bg-navy-800/50">
          <span className="text-slate-600 dark:text-slate-300">
            Lesson: <strong>{labelize(kind)}</strong> · Duration: <strong>{durationMin} min</strong>
          </span>
          <span className="font-semibold text-navy-900 dark:text-white">
            Estimated Charge:{' '}
            <span className={chargePreviewPaise > 0 ? 'text-teal-700 dark:text-teal-300' : 'text-emerald-600'}>
              {chargePreviewPaise > 0 ? formatINR(chargePreviewPaise) : 'Included in course credit'}
            </span>
          </span>
        </div>
      </div>

      {/* Slots Grid */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy-900 dark:text-white">
            <Calendar className="h-4 w-4 text-teal-600" /> Available Time Slots
          </h2>
          <button
            onClick={loadSlots}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-navy-700 dark:text-slate-200"
          >
            Refresh
          </button>
        </div>

        {loadingSlots ? (
          <div className="py-10 text-center text-sm text-slate-500">Checking instructor & vehicle availability...</div>
        ) : slots.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500 dark:border-navy-700">
            <Clock className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            No open slots for this filter. Try another date or change instructor preference.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {slots.slice(0, 18).map((slot) => {
              const key = `${slot.start}-${slot.vehicleId}-${slot.instructorId}`;
              return (
                <div
                  key={key}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 p-4 transition hover:border-teal-500 dark:border-navy-800"
                >
                  <div>
                    <p className="text-base font-bold text-navy-900 dark:text-white">
                      {formatTimeRange(slot.start, slot.end)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Instructor: <strong>{slot.instructorName || slot.instructorId}</strong> · Vehicle:{' '}
                      <strong>{slot.vehicleRegNo || slot.vehicleId}</strong>
                    </p>
                  </div>
                  <button
                    onClick={() => handleBook(slot)}
                    disabled={bookingSlot === key}
                    className="mt-3 w-full rounded-lg bg-teal-600 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                  >
                    {bookingSlot === key ? 'Confirming...' : 'Confirm Booking'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
