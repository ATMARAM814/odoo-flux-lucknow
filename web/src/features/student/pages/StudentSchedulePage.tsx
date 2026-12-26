import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Calendar, CalendarPlus, RefreshCw, X } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getTodayIst } from '../../../shared/dateUtils';
import { formatShortDate, formatTimeRange, labelize, studentApi } from '../studentApi';
import type { Lesson, SlotItem } from '../../operations/types';

export function StudentSchedulePage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [instructorNames, setInstructorNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<Lesson | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [rescheduleTarget, setRescheduleTarget] = useState<Lesson | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(() => getTodayIst());
  const [altSlots, setAltSlots] = useState<SlotItem[]>([]);

  const load = () => {
    if (!learnerId) return;
    setLoading(true);
    Promise.allSettled([
      studentApi.getLessons(learnerId),
      studentApi.listInstructors(),
    ])
      .then(([lessonsRes, instRes]) => {
        if (lessonsRes.status === 'fulfilled') {
          const data = lessonsRes.value;
          const nowMs = Date.now();
          const upcoming = (Array.isArray(data) ? data : [])
            .filter((l) => {
              if (!['booked', 'needs_rebooking'].includes(l.status)) return false;
              const endMs = new Date(l.end || l.start).getTime();
              return Number.isNaN(endMs) || endMs >= nowMs;
            })
            .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
          setLessons(upcoming);
        } else {
          setError(lessonsRes.reason?.message || 'Failed to load schedule');
        }
        if (instRes.status === 'fulfilled' && Array.isArray(instRes.value)) {
          const map: Record<string, string> = {};
          for (const inst of instRes.value) {
            map[inst.id] = inst.name;
          }
          setInstructorNames(map);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [learnerId]);

  const minutesUntil = (iso: string) => Math.round((new Date(iso).getTime() - Date.now()) / 60000);

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setError(null);
    try {
      await studentApi.cancelLesson(cancelTarget.id, {
        reason: cancelReason || 'Cancelled by student',
        source: 'learner',
      });
      setNotice(`Lesson ${cancelTarget.id} cancelled.`);
      setCancelTarget(null);
      setCancelReason('');
      load();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const loadAltSlots = async (lesson: Lesson, d: string) => {
    try {
      const vt = lesson.vehicleId?.startsWith('S') ? 'scooter' : 'car';
      const data = await studentApi.getSlots({ date: d, vehicleType: vt, learnerId });
      setAltSlots(Array.isArray(data) ? data : []);
    } catch {
      setAltSlots([]);
    }
  };

  const openReschedule = (lesson: Lesson) => {
    setRescheduleTarget(lesson);
    const d = lesson.start.slice(0, 10);
    setRescheduleDate(d);
    loadAltSlots(lesson, d);
  };

  const applyReschedule = async (slot: SlotItem) => {
    if (!rescheduleTarget) return;
    setError(null);
    try {
      const isLate = minutesUntil(rescheduleTarget.start) < 180;
      await studentApi.rescheduleLesson(rescheduleTarget.id, {
        start: slot.start,
        end: slot.end,
        vehicleId: slot.vehicleId || undefined,
        instructorId: slot.instructorId,
        confirmLatePolicy: isLate,
      });
      setNotice(`Rescheduled ${rescheduleTarget.id} to ${formatShortDate(slot.start)} ${formatTimeRange(slot.start, slot.end)}.`);
      setRescheduleTarget(null);
      load();
    } catch (e: any) {
      setError(`Could not reschedule (original booking preserved): ${e.message}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-navy-900 dark:text-white">My Schedule</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Cancel 3+ hours early with zero credit loss. Less than 3 hours counts as a late cancellation.
          </p>
        </div>
        <Link
          to="/student/book"
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          <CalendarPlus className="h-4 w-4" /> Book New Slot
        </Link>
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading your schedule...</div>
      ) : lessons.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-navy-700 dark:bg-navy-900">
          <Calendar className="mx-auto mb-2 h-8 w-8 text-slate-400" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No upcoming lessons scheduled.</p>
          <Link to="/student/book" className="mt-3 inline-flex rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white">
            Book Your First Lesson
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {lessons.map((l) => (
            <div
              key={l.id}
              className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-700 dark:bg-teal-900/30 dark:text-teal-300">
                    {labelize(l.status)}
                  </span>
                  <span className="text-xs font-medium text-slate-500">{labelize(l.kind)} · {l.id}</span>
                </div>
                <p className="mt-1.5 text-lg font-bold text-navy-900 dark:text-white">
                  {formatShortDate(l.start)} · {formatTimeRange(l.start, l.end)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Instructor:{' '}
                  <strong>
                    {l.instructorId
                      ? (() => {
                          const iName = l.instructorName || instructorNames[l.instructorId];
                          return iName ? `${iName} (${l.instructorId})` : l.instructorId;
                        })()
                      : 'Unassigned'}
                  </strong>{' '}
                  · Vehicle: <strong>{l.vehicleId || '—'}</strong>
                  {l.pickup ? ` · Pickup: ${l.pickup}` : ''}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => openReschedule(l)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-navy-700 dark:text-slate-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Reschedule
                </button>
                <button
                  onClick={() => setCancelTarget(l)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <X className="h-3.5 w-3.5" /> Cancel
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Cancel Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-navy-900">
            <h3 className="text-lg font-bold text-navy-900 dark:text-white">Cancel Lesson {cancelTarget.id}?</h3>
            <p className="mt-1 text-xs text-slate-500">
              {formatShortDate(cancelTarget.start)} · {formatTimeRange(cancelTarget.start, cancelTarget.end)}
            </p>
            {minutesUntil(cancelTarget.start) < 180 ? (
              <div className="mt-3 flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Less than 3 hours remain. Under school policy, this late cancellation <strong>will consume 1 lesson credit</strong>.
                </span>
              </div>
            ) : (
              <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                3+ hours before start — cancelling now will <strong>not</strong> consume a lesson credit.
              </div>
            )}
            <textarea
              rows={2}
              placeholder="Reason (optional)"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setCancelTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">
                Keep Lesson
              </button>
              <button onClick={confirmCancel} className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700">
                Confirm Cancellation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl dark:bg-navy-900">
            <h3 className="text-lg font-bold text-navy-900 dark:text-white">Reschedule {rescheduleTarget.id}</h3>
            <p className="mt-1 text-xs text-slate-500">Original booking stays safe if the new slot is unavailable.</p>
            <input
              type="date"
              value={rescheduleDate}
              onChange={(e) => {
                setRescheduleDate(e.target.value);
                loadAltSlots(rescheduleTarget, e.target.value);
              }}
              className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
            <div className="mt-4 space-y-2">
              {altSlots.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">No free slots on this date.</p>
              ) : (
                altSlots.slice(0, 10).map((s) => (
                  <button
                    key={`${s.start}-${s.vehicleId}-${s.instructorId}`}
                    onClick={() => applyReschedule(s)}
                    className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-left text-xs hover:border-teal-500 hover:bg-teal-50/40 dark:border-navy-700"
                  >
                    <span className="font-semibold text-navy-900 dark:text-white">{formatTimeRange(s.start, s.end)}</span>
                    <span className="text-slate-500">{s.instructorId} · {s.vehicleId}</span>
                  </button>
                ))
              )}
            </div>
            <div className="mt-4 flex justify-end">
              <button onClick={() => setRescheduleTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
