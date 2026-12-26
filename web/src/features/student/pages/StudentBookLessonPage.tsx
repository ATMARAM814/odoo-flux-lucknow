import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { useLiveSync } from '../../../shared/useLiveSync';
import { getTodayIst } from '../../../shared/dateUtils';
import { formatINR, formatShortDate, formatTimeRange, labelize, studentApi } from '../studentApi';
import type { Enrollment, Learner } from '../../office/types';
import type { SlotItem, UsageSummary } from '../../operations/types';

const getCurrentIstMinutes = () => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const hh = Number(parts.find((p) => p.type === 'hour')?.value || 0);
  const mm = Number(parts.find((p) => p.type === 'minute')?.value || 0);
  return hh * 60 + mm;
};

interface LessonOption {
  value: 'road' | 'extra' | 'simulator' | 'theory' | 'refresher';
  label: string;
  durationMin: number;
  enabled: boolean;
  reason?: string;
  requiresVehicle: boolean;
  isPaid: boolean;
  chargePaise: number;
}

export function StudentBookLessonPage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';

  const todayIst = getTodayIst();
  const [profile, setProfile] = useState<Learner | null>(null);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [loadingContext, setLoadingContext] = useState(true);

  const [date, setDate] = useState(() => getTodayIst());
  const [kind, setKind] = useState<LessonOption['value']>('road');
  const [preferredGender, setPreferredGender] = useState('');
  const [pickup, setPickup] = useState('');

  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [slotSelections, setSlotSelections] = useState<Record<string, { instructorId?: string; vehicleId?: string }>>({});
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);

  const [confirmSlot, setConfirmSlot] = useState<SlotItem | null>(null);
  const [acceptedCharge, setAcceptedCharge] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const reqSeqRef = useRef(0);

  const refreshContext = useCallback(async () => {
    if (!learnerId) return;
    setLoadingContext(true);
    try {
      const [p, e, u] = await Promise.allSettled([
        studentApi.getProfile(learnerId),
        studentApi.getEnrollments(learnerId),
        studentApi.getUsage(learnerId),
      ]);
      if (p.status === 'fulfilled') {
        setProfile(p.value);
        setPickup((prev) => prev || p.value.pickupLocation || '');
        if (p.value.instructorPreference === 'woman') setPreferredGender('female');
      }
      if (e.status === 'fulfilled') {
        setEnrollments(e.value);
        const active = e.value.find((x) => x.status === 'active') || e.value[0] || null;
        setEnrollment(active);
      }
      if (u.status === 'fulfilled') {
        setUsage(u.value);
      }
    } finally {
      setLoadingContext(false);
    }
  }, [learnerId]);

  useEffect(() => {
    refreshContext();
  }, [refreshContext]);

  const vehicleType = enrollment?.vehicleType || profile?.preferredVehicleType || 'car';
  const courseCode = enrollment?.courseCode || null;
  const hasDl = Boolean(profile?.hasDl);

  // Authoritative credit math (matches backend service.py)
  const practicalTotal = usage?.totalIncluded ?? enrollment?.includedLessons ?? 0;
  const practicalCompleted = usage?.completedIncluded ?? 0;
  const practicalConsumed = usage?.consumed ?? practicalCompleted;
  const practicalReserved = usage?.reservedFuture ?? 0;
  const practicalRemaining = usage?.remaining ?? Math.max(0, practicalTotal - practicalConsumed);
  const practicalAvailable =
    usage?.available ?? Math.max(0, practicalTotal - practicalConsumed - practicalReserved);

  const simTotal = usage?.simulatorTotal ?? enrollment?.simulatorCount ?? 0;
  const simCompleted = usage?.simulatorCompleted ?? 0;
  const simReserved = usage?.simulatorReserved ?? 0;
  const simAvailable = usage?.simulatorAvailable ?? Math.max(0, simTotal - simCompleted - simReserved);

  const theoryCompleted = usage?.theoryCompleted ?? 0;
  const theoryReserved = usage?.theoryReserved ?? 0;

  const extraPricePaise = usage?.extraPricePaise ?? enrollment?.extraPricePaise ?? 45000;
  const refresherPricePaise =
    usage?.refresherPricePaise ?? (courseCode === 'REFRESH' ? enrollment?.pricePaise ?? 70000 : 70000);

  const lessonOptions: LessonOption[] = useMemo(() => {
    const roadDur = vehicleType === 'scooter' ? 30 : 45;
    const isRefresherCourse = courseCode === 'REFRESH';
    const hasActiveEnrollment = Boolean(enrollment && enrollment.status === 'active');

    const roadOption: LessonOption = {
      value: 'road',
      label: `Regular Practical Lesson (${vehicleType === 'scooter' ? 'Scooter' : 'Dual-Control Car'})`,
      durationMin: roadDur,
      enabled: hasActiveEnrollment && !isRefresherCourse && practicalAvailable > 0,
      reason: !hasActiveEnrollment
        ? 'Requires an active course enrollment'
        : isRefresherCourse
        ? 'Refresher course uses pay-per-lesson Refresher bookings'
        : practicalAvailable <= 0
        ? 'No remaining practical lesson credits (use Extra Paid Lesson)'
        : undefined,
      requiresVehicle: true,
      isPaid: false,
      chargePaise: 0,
    };

    const extraOption: LessonOption = {
      value: 'extra',
      label: `Extra Paid Lesson (${formatINR(extraPricePaise)})`,
      durationMin: roadDur,
      enabled: hasActiveEnrollment && !isRefresherCourse,
      reason: !hasActiveEnrollment
        ? 'Requires an active course enrollment'
        : isRefresherCourse
        ? 'Refresher learners should select Refresher Lesson'
        : undefined,
      requiresVehicle: true,
      isPaid: true,
      chargePaise: extraPricePaise,
    };

    const simOption: LessonOption = {
      value: 'simulator',
      label: `Simulator Session (${simAvailable}/${simTotal} left)`,
      durationMin: 45,
      enabled: hasActiveEnrollment && simTotal > 0 && simAvailable > 0,
      reason: !hasActiveEnrollment
        ? 'Requires an active enrollment'
        : simTotal <= 0
        ? 'Not included in your course (Car Learner & Car + Licence only)'
        : simAvailable <= 0
        ? `All ${simTotal} included simulator sessions have been used or reserved`
        : undefined,
      requiresVehicle: false,
      isPaid: false,
      chargePaise: 0,
    };

    const theoryOption: LessonOption = {
      value: 'theory',
      label: 'Theory / Road Signs Class',
      durationMin: 45,
      enabled: hasActiveEnrollment && !isRefresherCourse,
      reason: !hasActiveEnrollment
        ? 'Requires an active course enrollment'
        : isRefresherCourse
        ? 'Theory classes are not included in the Refresher course'
        : undefined,
      requiresVehicle: false,
      isPaid: false,
      chargePaise: 0,
    };

    const refresherOption: LessonOption = {
      value: 'refresher',
      label: `Refresher Lesson (60 min · ${formatINR(refresherPricePaise)})`,
      durationMin: 60,
      enabled: isRefresherCourse || hasDl,
      reason:
        !isRefresherCourse && !hasDl
          ? 'An existing valid driving licence is required for Refresher training'
          : undefined,
      requiresVehicle: true,
      isPaid: true,
      chargePaise: refresherPricePaise,
    };

    return [roadOption, extraOption, simOption, theoryOption, refresherOption];
  }, [enrollment, courseCode, vehicleType, practicalAvailable, simTotal, simAvailable, extraPricePaise, refresherPricePaise, hasDl]);

  // Auto-select first eligible lesson type once context finishes loading
  useEffect(() => {
    if (loadingContext) return;
    const current = lessonOptions.find((o) => o.value === kind);
    if (!current || !current.enabled) {
      const fallback = lessonOptions.find((o) => o.enabled);
      if (fallback) setKind(fallback.value);
    }
  }, [loadingContext, enrollment?.id, courseCode, practicalAvailable, simAvailable, hasDl]);

  const selectedOption = lessonOptions.find((o) => o.value === kind) || lessonOptions[0];
  const isPastDate = Boolean(date && date < todayIst);
  const operatingHoursEndedToday =
    date === todayIst && getCurrentIstMinutes() + selectedOption.durationMin > 20 * 60;

  const loadSlots = useCallback(async () => {
    if (!learnerId || !date || !selectedOption.enabled) {
      setSlots([]);
      setSlotsError(null);
      setLoadingSlots(false);
      return;
    }
    if (date < getTodayIst()) {
      setSlots([]);
      setSlotsError('Cannot view or book slots for a past date. Please select today or a future date.');
      setLoadingSlots(false);
      return;
    }
    if (date === getTodayIst() && getCurrentIstMinutes() + selectedOption.durationMin > 20 * 60) {
      setSlots([]);
      setSlotsError(null);
      setLoadingSlots(false);
      return;
    }

    const reqId = ++reqSeqRef.current;
    setLoadingSlots(true);
    setSlotsError(null);
    try {
      const data = await studentApi.getSlots({
        date,
        vehicleType,
        durationMin: selectedOption.durationMin,
        kind,
        preferredGender: preferredGender || undefined,
        learnerId,
      });
      if (reqId !== reqSeqRef.current) return; // ignore stale response
      setSlots(Array.isArray(data) ? data : []);
    } catch (err: any) {
      if (reqId !== reqSeqRef.current) return;
      setSlots([]);
      setSlotsError(err?.message || 'Unable to load availability right now. Please try again.');
    } finally {
      if (reqId === reqSeqRef.current) setLoadingSlots(false);
    }
  }, [learnerId, date, vehicleType, selectedOption.durationMin, selectedOption.enabled, kind, preferredGender]);

  useEffect(() => {
    loadSlots();
  }, [loadSlots]);

  useLiveSync(
    () => {
      if (!confirmSlot && !submitting) {
        refreshContext();
        loadSlots();
      }
    },
    { intervalMs: 30_000, matchPrefixes: ['/operations/', '/support/', '/office/'] }
  );

  // Group duplicate (start, end) combinations so each time window renders ONCE
  const groupedSlots = useMemo(() => {
    const map = new Map<string, { key: string; start: string; end: string; items: SlotItem[] }>();
    for (const s of slots) {
      const key = `${s.start}|${s.end}`;
      let group = map.get(key);
      if (!group) {
        group = { key, start: s.start, end: s.end, items: [] };
        map.set(key, group);
      }
      group.items.push(s);
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime(),
    );
  }, [slots]);

  const openConfirmModal = (slot: SlotItem) => {
    setError(null);
    setSuccess(null);
    setAcceptedCharge(false);
    setConfirmSlot(slot);
  };

  const handleConfirmBooking = async () => {
    if (!confirmSlot || submitting) return;
    if (selectedOption.isPaid && !acceptedCharge) {
      setError('Please tick the confirmation box to accept the additional lesson charge.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const idemKey = `student-book-${learnerId}-${confirmSlot.start}-${kind}`;
      const created = await studentApi.createBooking(
        {
          learnerId,
          enrollmentId: enrollment?.id || null,
          kind,
          start: confirmSlot.start,
          end: confirmSlot.end,
          vehicleId: selectedOption.requiresVehicle ? confirmSlot.vehicleId : null,
          instructorId: confirmSlot.instructorId,
          vehicleType,
          pickup: selectedOption.requiresVehicle ? pickup.trim() || null : null,
          pickupRequired: selectedOption.requiresVehicle && Boolean(pickup.trim()),
          preferredGender: preferredGender || undefined,
          confirmExtraCharge: selectedOption.isPaid ? acceptedCharge : false,
        },
        idemKey,
      );
      setConfirmSlot(null);
      setAcceptedCharge(false);
      setSuccess(
        `Booking confirmed (${created.id}) for ${formatShortDate(date)} · ${formatTimeRange(
          created.start,
          created.end,
        )} with ${created.instructorName || created.instructorId}${
          created.vehicleId ? ` · Vehicle ${created.vehicleRegNo || created.vehicleId}` : ''
        }.`,
      );
      await Promise.all([refreshContext(), loadSlots()]);
    } catch (err: any) {
      setError(err?.message || 'Slot is no longer available. Please select another time.');
      setConfirmSlot(null);
      loadSlots();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900 dark:text-white">Book a Lesson</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {enrollment
            ? `${enrollment.courseName} (${enrollment.courseCode}) · Operating hours 6:00 AM – 8:00 PM IST`
            : 'Operating hours 6:00 AM – 8:00 PM IST'}
        </p>
      </div>

      {/* Authoritative Credits Overview */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-navy-800 dark:bg-navy-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Practical Credits</p>
          <p className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">
            {practicalAvailable} <span className="text-sm font-medium text-slate-500">/ {practicalTotal} available</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Completed: {practicalCompleted} · Consumed: {practicalConsumed} · Reserved: {practicalReserved} · Remaining: {practicalRemaining}
          </p>
        </div>

        {simTotal > 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-navy-800 dark:bg-navy-900">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Simulator Sessions</p>
            <p className="mt-1 text-2xl font-bold text-teal-700 dark:text-teal-300">
              {simAvailable} <span className="text-sm font-medium text-slate-500">/ {simTotal} available</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Completed: {simCompleted} · Reserved: {simReserved} · Separate from road credits
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-navy-800 dark:bg-navy-900">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Simulator Sessions</p>
            <p className="mt-1 text-sm font-semibold text-slate-600 dark:text-slate-300">Not included in course</p>
            <p className="mt-1 text-xs text-slate-500">Included in Car Learner & Car + Licence courses</p>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-navy-800 dark:bg-navy-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Theory Classes</p>
          <p className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">
            {theoryCompleted + theoryReserved}{' '}
            <span className="text-sm font-medium text-slate-500">attended / scheduled</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Completed: {theoryCompleted} · Scheduled: {theoryReserved} · Zero credit deduction
          </p>
        </div>
      </div>

      {enrollments.length > 1 && (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-navy-800 dark:bg-navy-900">
          <label className="mr-2 font-semibold text-slate-600 dark:text-slate-300">Enrollment:</label>
          <select
            value={enrollment?.id || ''}
            onChange={(e) => {
              const found = enrollments.find((x) => x.id === e.target.value) || null;
              setEnrollment(found);
            }}
            className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-navy-700 dark:bg-navy-800"
          >
            {enrollments.map((enr) => (
              <option key={enr.id} value={enr.id}>
                {enr.id} — {enr.courseName} ({enr.status})
              </option>
            ))}
          </select>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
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
              min={todayIst}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setError(null);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Lesson Type</label>
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as LessonOption['value']);
                setError(null);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            >
              {lessonOptions.map((opt) => (
                <option key={opt.value} value={opt.value} disabled={!opt.enabled}>
                  {opt.label}{!opt.enabled ? ' (Unavailable)' : ''}
                </option>
              ))}
            </select>
            {!selectedOption.enabled && selectedOption.reason && (
              <p className="mt-1 text-[11px] text-amber-700">{selectedOption.reason}</p>
            )}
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

          {selectedOption.requiresVehicle && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                <MapPin className="mr-1 inline h-3 w-3" /> Pickup Location
              </label>
              <input
                value={pickup}
                onChange={(e) => setPickup(e.target.value)}
                placeholder="Home pickup address (optional)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
              />
            </div>
          )}
        </div>

        {/* Dynamic Notice for Paid Extra Lesson when Credits Exist */}
        {kind === 'extra' && practicalAvailable > 0 && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              You still have <strong>{practicalAvailable}</strong> included practical credit(s). Choose{' '}
              <strong>Regular Practical Lesson</strong> if you want to use your course credit at no extra charge.
            </span>
          </div>
        )}

        {/* Charge Preview Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-4 py-2.5 text-xs dark:bg-navy-800/50">
          <span className="text-slate-600 dark:text-slate-300">
            Selected: <strong>{labelize(kind)}</strong> · Duration: <strong>{selectedOption.durationMin} min</strong>
            {selectedOption.requiresVehicle ? ` · Vehicle: ${vehicleType === 'scooter' ? 'Scooter' : 'Dual-Control Car'}` : ' · No road vehicle reserved'}
          </span>
          <span className="font-semibold text-navy-900 dark:text-white">
            Estimated Charge:{' '}
            <span className={selectedOption.chargePaise > 0 ? 'text-teal-700 dark:text-teal-300' : 'text-emerald-600'}>
              {selectedOption.chargePaise > 0 ? formatINR(selectedOption.chargePaise) : 'Included in Course'}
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
            disabled={loadingSlots}
            className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-navy-700 dark:text-slate-200"
          >
            <RefreshCw className={`h-3 w-3 ${loadingSlots ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {loadingSlots ? (
          <div className="py-10 text-center text-sm text-slate-500">Checking live availability...</div>
        ) : slotsError ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 py-8 text-center text-sm text-rose-700">
            <p>{slotsError}</p>
            <button
              onClick={loadSlots}
              className="mt-3 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Retry
            </button>
          </div>
        ) : isPastDate ? (
          <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
            Previous dates cannot be booked. Select today or a future date.
          </div>
        ) : operatingHoursEndedToday ? (
          <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
            <Clock className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            Operating hours for today (6:00 AM – 8:00 PM IST) have ended for a {selectedOption.durationMin}-minute lesson.
            Please choose tomorrow or a future date.
          </div>
        ) : !selectedOption.enabled ? (
          <div className="rounded-lg border border-dashed border-amber-200 bg-amber-50/50 py-10 text-center text-sm text-amber-800">
            {selectedOption.reason || 'This lesson type is not available for your current enrollment.'}
          </div>
        ) : slots.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500 dark:border-navy-700">
            <Clock className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            No open slots for this selection. Try another date or change your instructor preference.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {groupedSlots.map((group) => {
              const sel = slotSelections[group.key] || {};
              const uniqueInstructors = Array.from(
                new Map(
                  group.items.map((it) => [it.instructorId, it.instructorName || it.instructorId]),
                ).entries(),
              );
              const selectedInstructorId = sel.instructorId || '';
              const compatibleItems = selectedInstructorId
                ? group.items.filter((it) => it.instructorId === selectedInstructorId)
                : group.items;
              const uniqueVehicles = selectedOption.requiresVehicle
                ? Array.from(
                    new Map(
                      compatibleItems
                        .filter((it) => it.vehicleId)
                        .map((it) => [it.vehicleId as string, it.vehicleRegNo || (it.vehicleId as string)]),
                    ).entries(),
                  )
                : [];
              const selectedVehicleId = sel.vehicleId || '';
              const chosenSlot =
                compatibleItems.find(
                  (it) => !selectedVehicleId || it.vehicleId === selectedVehicleId,
                ) || compatibleItems[0] || group.items[0];

              return (
                <div
                  key={group.key}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 transition hover:border-teal-500 dark:border-navy-800"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-base font-bold text-navy-900 dark:text-white">
                          {formatTimeRange(group.start, group.end)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {selectedOption.durationMin} min ·{' '}
                          {selectedOption.isPaid ? formatINR(selectedOption.chargePaise) : 'Included in course'}
                        </p>
                      </div>
                      <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-700 dark:bg-teal-950/40 dark:text-teal-300">
                        {uniqueInstructors.length} avail
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <select
                        value={selectedInstructorId}
                        onChange={(e) =>
                          setSlotSelections((prev) => ({
                            ...prev,
                            [group.key]: { instructorId: e.target.value, vehicleId: '' },
                          }))
                        }
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800"
                      >
                        <option value="">Any Available Instructor ({uniqueInstructors.length})</option>
                        {uniqueInstructors.map(([id, name]) => (
                          <option key={id} value={id}>
                            {name} ({id})
                          </option>
                        ))}
                      </select>

                      {selectedOption.requiresVehicle && uniqueVehicles.length > 0 && (
                        <select
                          value={selectedVehicleId}
                          onChange={(e) =>
                            setSlotSelections((prev) => ({
                              ...prev,
                              [group.key]: { ...prev[group.key], vehicleId: e.target.value },
                            }))
                          }
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800"
                        >
                          <option value="">Any Compatible Vehicle ({uniqueVehicles.length})</option>
                          {uniqueVehicles.map(([id, label]) => (
                            <option key={id} value={id}>
                              {label} ({id})
                            </option>
                          ))}
                        </select>
                      )}
                      {!selectedOption.requiresVehicle && (
                        <p className="text-[11px] text-slate-500">
                          Resource: <strong>{kind === 'simulator' ? 'Simulator Bay' : 'Classroom (Group)'}</strong>
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => openConfirmModal(chosenSlot)}
                    className="w-full rounded-lg bg-teal-600 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    Select Slot
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Booking Summary & Confirmation Modal */}
      {confirmSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-navy-800 dark:bg-navy-900">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-navy-900 dark:text-white">
                <ShieldCheck className="h-5 w-5 text-teal-600" /> Confirm Booking
              </h3>
              <button onClick={() => setConfirmSlot(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 rounded-lg bg-slate-50 p-3.5 text-sm dark:bg-navy-800/60">
              <div className="flex justify-between">
                <span className="text-slate-500">Lesson Type</span>
                <strong className="text-navy-900 dark:text-white">{labelize(kind)}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Date</span>
                <strong>{formatShortDate(date)}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Time</span>
                <strong>{formatTimeRange(confirmSlot.start, confirmSlot.end)}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Duration</span>
                <strong>{selectedOption.durationMin} min</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Instructor</span>
                <strong>{confirmSlot.instructorName || confirmSlot.instructorId}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Resource</span>
                <strong>
                  {selectedOption.requiresVehicle
                    ? confirmSlot.vehicleRegNo || confirmSlot.vehicleId
                    : kind === 'simulator'
                    ? 'Simulator Resource'
                    : 'Theory Classroom'}
                </strong>
              </div>
              {selectedOption.requiresVehicle && pickup.trim() && (
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Pickup</span>
                  <strong className="text-right">{pickup.trim()}</strong>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 dark:border-navy-700">
                <span className="text-slate-500">Credit Impact</span>
                <strong>
                  {kind === 'road'
                    ? 'Reserves 1 practical credit'
                    : kind === 'simulator'
                    ? 'Reserves 1 simulator session'
                    : 'No included credit deducted'}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Estimated Charge</span>
                <strong className={selectedOption.chargePaise > 0 ? 'text-teal-700' : 'text-emerald-600'}>
                  {selectedOption.chargePaise > 0 ? formatINR(selectedOption.chargePaise) : 'Included in Course'}
                </strong>
              </div>
            </div>

            {kind === 'road' && (
              <p className="mt-3 text-[11.5px] text-slate-500">
                Cancellation policy: Cancelling <strong>3 hours or more</strong> before the lesson keeps your credit.
                Cancelling <strong>less than 3 hours</strong> before consumes 1 credit.
              </p>
            )}

            {selectedOption.isPaid && (
              <label className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                <input
                  type="checkbox"
                  checked={acceptedCharge}
                  onChange={(e) => setAcceptedCharge(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I understand and accept the additional charge of{' '}
                  <strong>{formatINR(selectedOption.chargePaise)}</strong> for this {labelize(kind)}.
                </span>
              </label>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setConfirmSlot(null)}
                disabled={submitting}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmBooking}
                disabled={submitting || (selectedOption.isPaid && !acceptedCharge)}
                className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {submitting ? 'Confirming...' : 'Confirm Booking'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
