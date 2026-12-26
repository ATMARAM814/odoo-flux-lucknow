import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarPlus, Check, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { useLiveSync } from '../../../shared/useLiveSync';
import { formatDateIst } from '../../../shared/dateUtils';
import { formatINR, labelize, studentApi } from '../studentApi';
import type { Enrollment, Invoice } from '../../office/types';
import type { UsageSummary } from '../../operations/types';

export function StudentCoursePage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    if (!learnerId) return;
    Promise.allSettled([
      studentApi.getEnrollments(learnerId),
      studentApi.getUsage(learnerId),
      studentApi.getInvoices(learnerId),
    ]).then(([e, u, inv]) => {
      if (e.status === 'fulfilled') setEnrollments(e.value);
      if (u.status === 'fulfilled') setUsage(u.value);
      if (inv.status === 'fulfilled') setInvoices(inv.value);
      setLoading(false);
    });
  }, [learnerId]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  useLiveSync(load, { intervalMs: 30_000, matchPrefixes: ['/office/', '/operations/'] });

  if (loading) return <div className="py-12 text-center text-sm text-slate-500">Loading course details...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-navy-900 dark:text-white">My Course</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Showing your original enrolled course snapshot. Lesson credits are tracked live by Operations.
          </p>
        </div>
        <Link
          to="/student/book"
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          <CalendarPlus className="h-4 w-4" /> Book a Lesson
        </Link>
      </div>

      {enrollments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-navy-700 dark:bg-navy-900">
          <BookOpen className="mx-auto mb-2 h-8 w-8 text-slate-400" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No active course enrollment yet.</p>
          <p className="mt-1 text-xs text-slate-500">Please contact FirstGear front office to complete your enrollment.</p>
        </div>
      ) : (
        enrollments.map((enr) => {
          const isCurrent = enr.status === 'active';
          const included = isCurrent ? usage?.totalIncluded ?? enr.includedLessons : enr.includedLessons;
          const completed = isCurrent ? usage?.completedIncluded ?? 0 : 0;
          const consumed = isCurrent ? usage?.consumed ?? 0 : 0;
          const reserved = isCurrent ? usage?.reservedFuture ?? 0 : 0;
          const remaining = isCurrent ? usage?.remaining ?? Math.max(0, included - consumed) : 0;

          return (
            <div
              key={enr.id}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-navy-800 dark:bg-navy-900"
            >
              <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 dark:border-navy-800 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-700 dark:bg-teal-900/30 dark:text-teal-300">
                      {enr.courseCode}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      {labelize(enr.status)}
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-2xl font-bold text-navy-900 dark:text-white">{enr.courseName}</h2>
                  <p className="text-xs text-slate-500">
                    Enrollment {enr.id} · Joined {formatDateIst(enr.createdAt || enr.enrolledOn)} · Plan: {labelize(enr.paymentPlan)}
                  </p>
                </div>
                {(() => {
                  const inv = invoices.find((i) => i.enrollmentId === enr.id && i.status !== 'void');
                  const totalPaise = inv ? inv.totalPaise : enr.pricePaise;
                  const basePaise = inv ? inv.subtotalPaise - inv.discountPaise : enr.pricePaise;
                  const gstPct = inv ? (inv.gstRateBps / 100).toFixed(inv.gstRateBps % 100 === 0 ? 0 : 2) : null;
                  return (
                    <div className="sm:text-right">
                      <p className="text-xs text-slate-500">
                        {inv ? 'Total Course Price (Incl. GST)' : 'Enrolled Snapshot Price'}
                      </p>
                      <p className="text-2xl font-bold tabular-nums text-navy-900 dark:text-white">
                        {formatINR(totalPaise)}
                      </p>
                      {inv && (
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Base {formatINR(basePaise)} + GST {gstPct}% ({formatINR(inv.gstPaise)})
                          {inv.govtFeePaise > 0 ? ` + Govt ${formatINR(inv.govtFeePaise)}` : ''}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500">Extra lesson: {formatINR(enr.extraPricePaise)}</p>
                    </div>
                  );
                })()}
              </div>

              {/* Authoritative Lesson Counters from Operations */}
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  ['Included Lessons', enr.includedLessons > 0 ? included : 'Pay/use'],
                  ['Duration', `${enr.durationMin} min`],
                  ['Completed', completed],
                  ['Reserved Future', reserved],
                  ['Remaining', enr.includedLessons > 0 ? remaining : '—'],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-xl bg-slate-50 p-3 dark:bg-navy-800/50">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-navy-900 dark:text-white">{val}</p>
                  </div>
                ))}
              </div>

              {/* Benefits */}
              <div className="mt-4 flex flex-wrap gap-2">
                {enr.simulatorCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                    <Check className="h-3.5 w-3.5 text-teal-600" /> {enr.simulatorCount} Simulator Sessions
                  </span>
                )}
                {enr.includesHomePickup && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                    <Check className="h-3.5 w-3.5 text-teal-600" /> Home Pickup
                  </span>
                )}
                {enr.includesTheory && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                    <Check className="h-3.5 w-3.5 text-teal-600" /> Theory Classes
                  </span>
                )}
                {enr.includesLicenceAssistance && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700 dark:bg-teal-900/30 dark:text-teal-300">
                    <ShieldCheck className="h-3.5 w-3.5" /> Licence Assistance + RTO Booking + Test Car
                  </span>
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
