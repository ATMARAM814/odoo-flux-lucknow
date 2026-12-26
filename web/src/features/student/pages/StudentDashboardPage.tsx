import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  BookOpen,
  CalendarPlus,
  Car,
  CheckCircle2,
  Clock,
  CreditCard,
  FileCheck2,
  FileUp,
  GraduationCap,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { formatINR, formatShortDate, formatTimeRange, labelize, studentApi } from '../studentApi';
import type { Enrollment, Learner } from '../../office/types';
import type { StudentAlert, StudentBalance } from '../studentApi';
import type { Lesson, UsageSummary } from '../../operations/types';

export function StudentDashboardPage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';

  const [profile, setProfile] = useState<Learner | null>(null);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [balance, setBalance] = useState<StudentBalance | null>(null);
  const [summary, setSummary] = useState<any | null>(null);
  const [alerts, setAlerts] = useState<StudentAlert[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!learnerId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.allSettled([
      studentApi.getProfile(learnerId),
      studentApi.getEnrollments(learnerId),
      studentApi.getUsage(learnerId),
      studentApi.getLessons(learnerId),
      studentApi.getBalance(learnerId),
      studentApi.getLicenceSummary(learnerId),
      studentApi.getAlerts(),
    ]).then(([p, e, u, l, b, s, a]) => {
      if (p.status === 'fulfilled') setProfile(p.value);
      if (e.status === 'fulfilled') setEnrollments(e.value);
      if (u.status === 'fulfilled') setUsage(u.value);
      if (l.status === 'fulfilled') setLessons(l.value);
      if (b.status === 'fulfilled') setBalance(b.value);
      if (s.status === 'fulfilled') setSummary(s.value);
      if (a.status === 'fulfilled') setAlerts(Array.isArray(a.value) ? a.value : []);
      setLoading(false);
    });
  }, [learnerId]);

  if (!learnerId) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-navy-800 dark:bg-navy-900">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Your account is not linked to a learner profile yet. Please contact the driving school office.
        </p>
      </div>
    );
  }

  if (loading) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading your driving dashboard...</div>;
  }

  const activeEnrollment = enrollments.find((e) => e.status === 'active') || enrollments[0];
  const isTrialOnly = !activeEnrollment;
  const upcomingLessons = lessons
    .filter((l) => l.status === 'booked')
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
  const nextLesson = upcomingLessons[0];
  const totalLessons = usage?.totalIncluded ?? activeEnrollment?.includedLessons ?? 0;
  const completedLessons = usage?.completedIncluded ?? lessons.filter((l) => l.status === 'completed' && l.kind === 'road').length;
  const remainingLessons = usage?.remaining ?? Math.max(0, totalLessons - completedLessons);
  const reservedLessons = usage?.reservedFuture ?? upcomingLessons.length;
  const progressPct = totalLessons > 0 ? Math.min(100, Math.round((completedLessons / totalLessons) * 100)) : 0;
  const unreadAlerts = alerts.filter((a) => !(a.isRead ?? a.read));

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-navy-900 via-navy-800 to-teal-800 p-6 text-white shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="mb-1 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-0.5 text-xs font-medium text-teal-100">
              <span>Learner ID: {learnerId}</span>
              <span>· {activeEnrollment ? activeEnrollment.courseName : 'Trial Account'}</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              Welcome back, {profile?.name || user?.name}
            </h1>
            <p className="mt-1 text-sm text-navy-100">
              {isTrialOnly
                ? 'Your trial lesson account is active! Once you enroll in a course, your full lessons, progress, and billing will appear here.'
                : nextLesson
                ? `Your next lesson is on ${formatShortDate(nextLesson.start)} at ${formatTimeRange(nextLesson.start, nextLesson.end)}.`
                : 'No upcoming lesson booked yet — reserve your next driving slot anytime.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/student/book"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-400 transition"
            >
              <CalendarPlus className="h-4 w-4" />
              Book a Lesson
            </Link>
            <Link
              to="/student/mock-tests"
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20 transition"
            >
              <BookOpen className="h-4 w-4" />
              Take Mock Test
            </Link>
          </div>
        </div>

        {/* Course Completion Progress Bar */}
        {totalLessons > 0 && (
          <div className="mt-5">
            <div className="mb-1.5 flex justify-between text-xs font-medium text-teal-100">
              <span>Practical Lesson Progress</span>
              <span className="tabular-nums">
                {completedLessons} of {totalLessons} completed ({progressPct}%)
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-teal-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Remaining Lessons</span>
            <Car className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-navy-900 dark:text-white">
            {totalLessons > 0 ? remainingLessons : 'Pay/use'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {completedLessons} completed · {reservedLessons} reserved
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Mock Test Best</span>
            <GraduationCap className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-navy-900 dark:text-white">
            {summary?.mockBestPercent != null ? `${summary.mockBestPercent}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary?.ready ? 'Theory Ready' : 'Keep practising road signs'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Licence Status</span>
            <FileCheck2 className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 text-lg font-bold text-navy-900 dark:text-white">
            {labelize(summary?.licenceStage || (profile?.hasLl ? 'll_issued' : 'documents_pending'))}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary?.nextTestDate ? `RTO Test: ${formatShortDate(summary.nextTestDate)}` : 'No test scheduled'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Pending Fees</span>
            <CreditCard className="h-4 w-4 text-teal-600" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${
              (balance?.duePaise ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'
            }`}
          >
            {formatINR(balance?.duePaise ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Paid: {formatINR(balance?.paidPaise ?? 0)}
          </p>
        </div>
      </div>

      {/* Main 2-column content */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Next Lesson Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-navy-900 dark:text-white">Next Scheduled Lesson</h2>
            <Link to="/student/schedule" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-600 hover:text-teal-700">
              Full Schedule <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {nextLesson ? (
            <div className="flex flex-col gap-4 rounded-xl border border-teal-100 bg-teal-50/60 p-4 dark:border-teal-900/50 dark:bg-teal-900/10 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-teal-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    {labelize(nextLesson.kind)}
                  </span>
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Booking {nextLesson.id}
                  </span>
                </div>
                <p className="text-lg font-bold text-navy-900 dark:text-white">
                  {formatShortDate(nextLesson.start)} · {formatTimeRange(nextLesson.start, nextLesson.end)}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Instructor: <strong>{nextLesson.instructorId}</strong> · Vehicle: <strong>{nextLesson.vehicleId}</strong>
                  {nextLesson.pickup ? ` · Pickup: ${nextLesson.pickup}` : ''}
                </p>
              </div>
              <Link
                to="/student/schedule"
                className="inline-flex items-center justify-center rounded-lg border border-teal-600 bg-white px-3.5 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-50"
              >
                Manage / Reschedule
              </Link>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center dark:border-navy-700">
              <Clock className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No upcoming lessons booked</p>
              <p className="mt-1 text-xs text-slate-500">Pick a convenient slot between 6:00 AM and 8:00 PM.</p>
              <Link
                to="/student/book"
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
              >
                <CalendarPlus className="h-3.5 w-3.5" /> Book Now
              </Link>
            </div>
          )}

          {/* Quick Actions */}
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              { to: '/student/documents', label: 'Upload Documents', sub: labelize(profile?.documentStatus || 'missing'), icon: FileUp },
              { to: '/student/progress', label: 'Driving Progress', sub: 'Skills & feedback', icon: TrendingUp },
              { to: '/student/payments', label: 'Payments & Invoices', sub: balance?.hasPendingDues ? 'Balance pending' : 'All clear', icon: CreditCard },
            ].map(({ to, label, sub, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 transition hover:border-teal-500 hover:bg-teal-50/40 dark:border-navy-800 dark:hover:bg-navy-800/60"
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                <div>
                  <p className="text-xs font-semibold text-navy-900 dark:text-white">{label}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{sub}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Notifications Preview */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-navy-900 dark:text-white">
              <Bell className="h-4 w-4 text-teal-600" />
              Recent Alerts
              {unreadAlerts.length > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {unreadAlerts.length}
                </span>
              )}
            </h2>
            <Link to="/student/notifications" className="text-xs font-semibold text-teal-600 hover:text-teal-700">
              View all
            </Link>
          </div>

          {alerts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-navy-700">
              <CheckCircle2 className="mx-auto mb-1.5 h-6 w-6 text-emerald-500" />
              You're all caught up!
            </div>
          ) : (
            <div className="space-y-2.5">
              {alerts.slice(0, 4).map((al) => (
                <div
                  key={al.id}
                  className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs dark:border-navy-800 dark:bg-navy-800/40"
                >
                  <p className="font-medium text-navy-900 dark:text-white">{al.message || al.text}</p>
                  <p className="mt-1 text-[11px] text-slate-500">{formatShortDate(al.dueAt || al.createdAt)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
