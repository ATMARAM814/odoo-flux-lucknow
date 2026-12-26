import { useEffect, useState } from 'react';
import { useAuth } from '../../../shared/auth';
import { formatShortDate, formatTimeRange, labelize, studentApi } from '../studentApi';
import type { Lesson } from '../../operations/types';

export function StudentHistoryPage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!learnerId) return;
    setLoading(true);
    studentApi
      .getLessons(learnerId)
      .then((data) => setLessons((Array.isArray(data) ? data : []).sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime())))
      .finally(() => setLoading(false));
  }, [learnerId]);

  const filtered =
    filter === 'all'
      ? lessons.filter((l) => l.status !== 'booked')
      : lessons.filter((l) => l.status === filter);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-navy-900 dark:text-white">Lesson History</h1>
          <p className="text-sm text-slate-500">Authoritative lesson records from Operations.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {['all', 'completed', 'booked', 'cancelled', 'late_cancelled'].map((st) => (
            <button
              key={st}
              onClick={() => setFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                filter === st
                  ? 'bg-teal-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300'
              }`}
            >
              {labelize(st)}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-navy-800 dark:bg-navy-900">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading lesson history...</div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">No lessons match this filter.</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wider text-slate-500 dark:border-navy-800 dark:bg-navy-800/50">
              <tr>
                <th className="px-4 py-3">Lesson</th>
                <th className="px-4 py-3">Date & Time</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Instructor</th>
                <th className="px-4 py-3">Vehicle</th>
                <th className="px-4 py-3 text-right">Minutes</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {filtered.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-semibold text-navy-900 dark:text-white">{l.id}</td>
                  <td className="px-4 py-3">
                    <div>{formatShortDate(l.start)}</div>
                    <div className="text-xs text-slate-500">{formatTimeRange(l.start, l.end)}</div>
                  </td>
                  <td className="px-4 py-3">{labelize(l.kind)}</td>
                  <td className="px-4 py-3">{l.instructorId}</td>
                  <td className="px-4 py-3">{l.vehicleId}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{l.actualMinutes || '—'}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                      {labelize(l.status)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
