import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Car,
  CheckCircle2,
  CreditCard,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLiveSync } from '../../../shared/useLiveSync';
import { apiRequest } from '../../../shared/api';
import { formatDate } from '../../../shared/types';
import { formatINR } from '../utils';

interface OwnerSummary {
  period: string;
  fromDate: string;
  toDate: string;
  timezone: string;
  kpis: {
    totalRevenueCollectedPaise: number;
    testModeRevenuePaise: number;
    schoolBilledPaise: number;
    totalOperatingExpensesPaidPaise: number;
    netOperatingCashBalancePaise: number;
    outstandingStudentFeesPaise: number;
    unpaidLearnersCount: number;
    activeStudentsCount: number;
    newEnrollmentsCount: number;
  };
  charts: {
    revenueVsExpenses: Array<{ date: string; revenuePaise: number; expensePaise: number }>;
    revenueByCourse: Array<{ courseCode: string; courseName: string; amountPaise: number }>;
  };
  todaysOperations: {
    date: string;
    scheduledLessons: number;
    completedLessons: number;
    availableVehicles: number;
    availableInstructors: number;
  };
  alerts: Array<{
    key: string;
    title: string;
    count: number;
    detail: string;
    severity: 'high' | 'medium' | 'ok';
    href: string;
  }>;
}

type PeriodKey = 'today' | 'week' | 'month' | 'custom';

export function ReportsPage({ onOpenLearner: _onOpenLearner }: { onOpenLearner?: (id: string) => void }) {
  const [period, setPeriod] = useState<PeriodKey>('today');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState<OwnerSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (p: PeriodKey = period, f = fromDate, t = toDate, noCache = false) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ period: p });
        if (p === 'custom' && f && t) {
          qs.set('from', f);
          qs.set('to', t);
        }
        const res = await apiRequest<OwnerSummary>(`/support/admin/owner-summary?${qs.toString()}`, {
          noCache,
        });
        setData(res);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Unable to load owner dashboard summary.');
      } finally {
        setLoading(false);
      }
    },
    [period, fromDate, toDate]
  );

  useEffect(() => {
    if (period !== 'custom') {
      load(period);
    }
  }, [period, load]);

  useLiveSync(
    () => {
      if (!loading) load(period, fromDate, toDate, true);
    },
    { intervalMs: 30_000, matchPrefixes: ['/office/', '/support/', '/operations/'] }
  );

  const trendData = (data?.charts.revenueVsExpenses || []).map((r) => ({
    label: r.date.slice(5),
    Revenue: Math.round(r.revenuePaise / 100),
    Expenses: Math.round(r.expensePaise / 100),
  }));

  const courseData = (data?.charts.revenueByCourse || []).map((c) => ({
    name: c.courseName || c.courseCode,
    Revenue: Math.round(c.amountPaise / 100),
    rawPaise: c.amountPaise,
  }));

  return (
    <div className="space-y-5">
      {/* Compact Date Filter Toolbar */}
      <div className="fg-card" style={{ padding: 14, marginBottom: 0 }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['today', 'Today'],
                ['week', 'This Week'],
                ['month', 'This Month'],
                ['custom', 'Custom Range'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`fg-btn fg-btn-sm ${period === key ? 'fg-btn-primary' : ''}`}
                onClick={() => {
                  setPeriod(key);
                  if (key === 'custom' && data) {
                    if (!fromDate) setFromDate(data.fromDate);
                    if (!toDate) setToDate(data.toDate);
                  }
                }}
              >
                {label}
              </button>
            ))}
            {period === 'custom' && (
              <>
                <input
                  className="fg-input"
                  style={{ width: 145 }}
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
                <input
                  className="fg-input"
                  style={{ width: 145 }}
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
                <button
                  type="button"
                  className="fg-btn fg-btn-sm fg-btn-primary"
                  disabled={!fromDate || !toDate || fromDate > toDate}
                  onClick={() => load('custom', fromDate, toDate, true)}
                >
                  Apply
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500">
            {data && (
              <span className="tabular-nums">
                {formatDate(data.fromDate)} – {formatDate(data.toDate)} (IST)
              </span>
            )}
            <button
              type="button"
              className="fg-btn fg-btn-sm"
              onClick={() => load(period, fromDate, toDate, true)}
              disabled={loading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="fg-alert fg-alert-error flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" className="fg-btn fg-btn-sm" onClick={() => load(period, fromDate, toDate, true)}>
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="fg-kpi animate-pulse h-28" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* 1. Six Primary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="fg-kpi">
              <div className="flex items-center justify-between">
                <span className="fg-kpi-label">Total Revenue Collected</span>
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="fg-kpi-val" style={{ color: 'var(--fg-ok)' }}>
                {formatINR(data.kpis.totalRevenueCollectedPaise)}
              </div>
              <div className="fg-kpi-sub">
                Excl. govt pass-through · Billed: {formatINR(data.kpis.schoolBilledPaise)}
                {data.kpis.testModeRevenuePaise > 0 && (
                  <span className="block text-amber-600 mt-0.5">
                    Includes {formatINR(data.kpis.testModeRevenuePaise)} Razorpay Test Mode
                  </span>
                )}
              </div>
            </div>

            <div className="fg-kpi">
              <div className="flex items-center justify-between">
                <span className="fg-kpi-label">Total Operating Expenses Paid</span>
                <TrendingDown className="h-4 w-4 text-rose-600" />
              </div>
              <div className="fg-kpi-val" style={{ color: 'var(--fg-bad)' }}>
                {formatINR(data.kpis.totalOperatingExpensesPaidPaise)}
              </div>
              <div className="fg-kpi-sub">Fuel, maintenance &amp; paid instructor payroll</div>
            </div>

            <div className="fg-kpi">
              <div className="flex items-center justify-between">
                <span className="fg-kpi-label">Net Operating Cash Balance</span>
                <Wallet className="h-4 w-4 text-teal-600" />
              </div>
              <div
                className="fg-kpi-val"
                style={{
                  color: data.kpis.netOperatingCashBalancePaise >= 0 ? 'var(--fg-accent)' : 'var(--fg-bad)',
                }}
              >
                {formatINR(data.kpis.netOperatingCashBalancePaise)}
              </div>
              <div className="fg-kpi-sub">Collected revenue minus expenses paid (cash flow)</div>
            </div>

            <div className="fg-kpi">
              <div className="flex items-center justify-between">
                <span className="fg-kpi-label">Outstanding Student Fees</span>
                <CreditCard className="h-4 w-4 text-amber-600" />
              </div>
              <div
                className="fg-kpi-val"
                style={{
                  color: data.kpis.outstandingStudentFeesPaise > 0 ? 'var(--fg-bad)' : 'var(--fg-ok)',
                }}
              >
                {formatINR(data.kpis.outstandingStudentFeesPaise)}
              </div>
              <div className="fg-kpi-sub">
                Current snapshot · {data.kpis.unpaidLearnersCount} learner(s) with dues
              </div>
            </div>

            <div className="fg-kpi">
              <div className="flex items-center justify-between">
                <span className="fg-kpi-label">Active Students</span>
                <Users className="h-4 w-4 text-navy-700 dark:text-teal-400" />
              </div>
              <div className="fg-kpi-val">{data.kpis.activeStudentsCount}</div>
              <div className="fg-kpi-sub">Current snapshot · Active course enrollments</div>
            </div>

            <div className="fg-kpi">
              <div className="flex items-center justify-between">
                <span className="fg-kpi-label">New Enrollments</span>
                <UserPlus className="h-4 w-4 text-teal-600" />
              </div>
              <div className="fg-kpi-val">{data.kpis.newEnrollmentsCount}</div>
              <div className="fg-kpi-sub">Selected period ({formatDate(data.fromDate)} – {formatDate(data.toDate)})</div>
            </div>
          </div>

          {/* 2. Two Essential Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="fg-card" style={{ marginTop: 0 }}>
              <div className="fg-card-head">
                <h3>Revenue vs Expenses Over Time</h3>
                <span className="text-xs text-slate-400">₹ INR · Selected period</span>
              </div>
              {trendData.length === 0 ? (
                <div className="fg-empty">No revenue or expense transactions recorded in this period.</div>
              ) : (
                <div className="h-64 w-full px-2 pb-3">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: number) => `₹${val.toLocaleString('en-IN')}`} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="Revenue" fill="#0d9488" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Expenses" fill="#e11d48" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="fg-card" style={{ marginTop: 0 }}>
              <div className="fg-card-head">
                <h3>Revenue by Course</h3>
                <span className="text-xs text-slate-400">Excl. govt fees · Selected period</span>
              </div>
              {courseData.length === 0 ? (
                <div className="fg-empty">No course invoices recorded in this period.</div>
              ) : (
                <div className="h-64 w-full px-2 pb-3">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={courseData} layout="vertical" margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: number) => `₹${val.toLocaleString('en-IN')}`} />
                      <Bar dataKey="Revenue" fill="#1f365f" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* 3. Today's Operations + 4. Requires Attention */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="fg-card" style={{ marginTop: 0 }}>
              <div className="fg-card-head">
                <h3>Today&apos;s Operations</h3>
                <span className="text-xs text-slate-400">Current snapshot · {formatDate(data.todaysOperations.date)}</span>
              </div>
              <div className="grid grid-cols-2 gap-3 p-4">
                <div className="rounded-xl border border-slate-200 dark:border-navy-700 p-3.5 flex items-center gap-3">
                  <CalendarDays className="h-5 w-5 text-teal-600 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">Scheduled Lessons</p>
                    <p className="text-xl font-bold tabular-nums">{data.todaysOperations.scheduledLessons}</p>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-navy-700 p-3.5 flex items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">Completed Lessons</p>
                    <p className="text-xl font-bold tabular-nums">{data.todaysOperations.completedLessons}</p>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-navy-700 p-3.5 flex items-center gap-3">
                  <Car className="h-5 w-5 text-navy-700 dark:text-teal-400 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">Available Vehicles</p>
                    <p className="text-xl font-bold tabular-nums">{data.todaysOperations.availableVehicles}</p>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-navy-700 p-3.5 flex items-center gap-3">
                  <UserCheck className="h-5 w-5 text-navy-700 dark:text-teal-400 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">Available Instructors</p>
                    <p className="text-xl font-bold tabular-nums">{data.todaysOperations.availableInstructors}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="fg-card" style={{ marginTop: 0 }}>
              <div className="fg-card-head">
                <h3>Requires Attention</h3>
                <span className="text-xs text-slate-400">Priority operational alerts</span>
              </div>
              <div className="p-4 space-y-2.5">
                {data.alerts.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3.5 text-sm text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>All clear — no urgent alerts right now.</span>
                  </div>
                ) : (
                  data.alerts.map((a) => (
                    <Link
                      key={a.key}
                      to={a.href}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition hover:shadow-sm ${
                        a.severity === 'high'
                          ? 'border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30'
                          : 'border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <AlertTriangle
                          className={`h-4 w-4 shrink-0 mt-0.5 ${
                            a.severity === 'high' ? 'text-rose-600' : 'text-amber-600'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-navy-900 dark:text-white truncate">{a.title}</p>
                          <p className="text-xs text-slate-600 dark:text-slate-300">{a.detail}</p>
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </Link>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
