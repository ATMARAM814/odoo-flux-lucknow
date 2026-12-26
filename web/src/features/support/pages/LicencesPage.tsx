import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  FileCheck2,
  Info,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDate } from '../../../shared/types';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

type FilterKey =
  | 'all'
  | 'll_pending'
  | 'll_issued'
  | 'eligible_pdl'
  | 'eligible_not_applied'
  | 'pdl_pending'
  | 'rto_updates'
  | 'expiring'
  | 'completed';

interface TimelineStep {
  step: number;
  label: string;
  status: string;
  state: 'done' | 'active' | 'warning' | 'danger' | 'pending';
  detail: string;
}

interface LicenceRow {
  learnerId: string;
  learnerName: string;
  phone: string | null;
  email: string | null;
  caseId: string | null;
  stage: string;
  llStatus: string;
  pdlStatus: string;
  pdlApplied: boolean;
  eligibleNotApplied: boolean;
  hasRtoUpdate: boolean;
  rtoLabel: string;
  isCompleted: boolean;
  isExistingLlHolder: boolean;
  llNumber: string | null;
  llIssueDate: string | null;
  llRecordedExpiryDate: string | null;
  llTestDate: string | null;
  pdlEligibilityDate: string | null;
  effectiveExpiryDate: string | null;
  daysRemainingWaiting: number | null;
  daysRemainingExpiry: number | null;
  eligibilityState: string;
  rtoReference: string | null;
  nextTestDate: string | null;
  permanentLicenceNumber: string | null;
  permanentIssueDate: string | null;
  notes: string | null;
  timeline: TimelineStep[];
}

interface OverviewResponse {
  summary: {
    totalLearners: number;
    llPending: number;
    llIssued: number;
    eligibleForPdl: number;
    eligibleNotAppliedPdl: number;
    pdlPending: number;
    rtoUpdates: number;
    expiringOrExpired: number;
    completed: number;
  };
  learners: LicenceRow[];
}

const STAGE_OPTIONS = [
  { value: 'documents_pending', label: '1. LL Application — Not Started' },
  { value: 'documents_collected', label: '1. Documents Collected' },
  { value: 'll_application', label: '1. LL Application — Submitted' },
  { value: 'll_test_scheduled', label: '1. LL Test Scheduled' },
  { value: 'll_issued', label: '2. LL Issued' },
  { value: 'waiting_period', label: '3. Waiting Period (30 days)' },
  { value: 'eligible_for_test', label: '3. Eligible for PDL' },
  { value: 'driving_test_scheduled', label: '4-5. PDL Applied / RTO Scheduled' },
  { value: 'driving_test_failed', label: '5. RTO Retest Needed' },
  { value: 'driving_test_passed', label: '5. RTO Passed (Awaiting DL)' },
  { value: 'permanent_licence_issued', label: '6. DL Issued — Completed' },
];

function StepIcon({ state }: { state: TimelineStep['state'] }) {
  if (state === 'done') return <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />;
  if (state === 'danger') return <XCircle className="h-5 w-5 text-rose-600 shrink-0" />;
  if (state === 'warning') return <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />;
  if (state === 'active') return <Clock className="h-5 w-5 text-teal-600 shrink-0" />;
  return <Circle className="h-5 w-5 text-slate-300 dark:text-navy-600 shrink-0" />;
}

export function LicencesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isStaff = user?.role === 'staff';
  const isLearner = user?.role === 'learner';

  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [selected, setSelected] = useState<LicenceRow | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    stage: 'documents_pending',
    llNumber: '',
    llIssueDate: '',
    llRecordedExpiryDate: '',
    rtoReference: '',
    nextTestDate: '',
    permanentLicenceNumber: '',
    permanentIssueDate: '',
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<OverviewResponse>('/support/licences/overview');
      setData(res);
      if (isLearner && res.learners.length === 1) {
        setSelected(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load licence journey');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openLearner = (row: LicenceRow) => {
    setSelected(row);
    setForm({
      stage: row.stage,
      llNumber: row.llNumber || '',
      llIssueDate: row.llIssueDate || '',
      llRecordedExpiryDate: row.llRecordedExpiryDate || '',
      rtoReference: row.rtoReference || '',
      nextTestDate: row.nextTestDate || '',
      permanentLicenceNumber: row.permanentLicenceNumber || '',
      permanentIssueDate: row.permanentIssueDate || '',
      notes: row.notes || '',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !isStaff) return;
    setSaving(true);
    try {
      const hasDl = Boolean(form.permanentLicenceNumber.trim() && form.permanentIssueDate);
      await apiRequest(`/support/licences/${selected.learnerId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stage: hasDl ? 'permanent_licence_issued' : form.stage,
          llNumber: form.llNumber.trim() || null,
          llIssueDate: form.llIssueDate || null,
          llRecordedExpiryDate: form.llRecordedExpiryDate || null,
          rtoReference: form.rtoReference.trim() || null,
          nextTestDate: form.nextTestDate || null,
          permanentLicenceNumber: form.permanentLicenceNumber.trim() || null,
          permanentIssueDate: form.permanentIssueDate || null,
          notes: form.notes.trim() || null,
        }),
      });
      toast.push(
        hasDl
          ? `${selected.learnerName}'s licensing journey marked Completed`
          : `Updated licensing progress for ${selected.learnerName}`,
        'success',
      );
      setSelected(null);
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to save licence details', 'error');
    } finally {
      setSaving(false);
    }
  };

  const applyFilter = (rows: LicenceRow[]) => {
    return rows.filter((r) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!r.learnerId.toLowerCase().includes(q) && !r.learnerName.toLowerCase().includes(q)) return false;
      }
      if (filter === 'll_pending') return !r.llIssueDate && !r.isCompleted;
      if (filter === 'll_issued') return Boolean(r.llIssueDate);
      if (filter === 'eligible_pdl') return (r.eligibilityState === 'eligible' || r.eligibilityState === 'expiring_soon') && !r.isCompleted;
      if (filter === 'eligible_not_applied') return r.eligibleNotApplied;
      if (filter === 'pdl_pending') return Boolean(r.llIssueDate) && !r.isCompleted;
      if (filter === 'rto_updates') return r.hasRtoUpdate && !r.isCompleted;
      if (filter === 'expiring') return (r.eligibilityState === 'expiring_soon' || r.eligibilityState === 'expired') && !r.isCompleted;
      if (filter === 'completed') return r.isCompleted;
      return true;
    });
  };

  const filtered = applyFilter(data?.learners || []);

  const statCards: { key: FilterKey; label: string; value: number; tone: string }[] = data
    ? [
        { key: 'll_pending', label: 'LL Pending', value: data.summary.llPending, tone: 'text-slate-700 dark:text-slate-200' },
        { key: 'll_issued', label: 'LL Issued', value: data.summary.llIssued, tone: 'text-teal-700 dark:text-teal-300' },
        { key: 'eligible_pdl', label: 'Eligible for PDL', value: data.summary.eligibleForPdl, tone: 'text-emerald-700 dark:text-emerald-300' },
        { key: 'pdl_pending', label: 'PDL Pending', value: data.summary.pdlPending, tone: 'text-amber-700 dark:text-amber-300' },
        { key: 'rto_updates', label: 'RTO Progress', value: data.summary.rtoUpdates, tone: 'text-sky-700 dark:text-sky-300' },
        { key: 'expiring', label: 'LL Expiring / Exp.', value: data.summary.expiringOrExpired, tone: 'text-rose-700 dark:text-rose-300' },
        { key: 'completed', label: 'Completed (DL)', value: data.summary.completed, tone: 'text-emerald-700 dark:text-emerald-300' },
      ]
    : [];

  // Dedicated read-only My Licence Journey view for Learners
  if (isLearner) {
    const mine = data?.learners[0];
    return (
      <div className="space-y-5">
        <PageHeader
          title="My Licence Journey"
          subtitle="Read-only chronological tracker for your LL, PDL eligibility, RTO updates, and final DL issuance"
        />
        <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 dark:border-sky-900/50 bg-sky-50 dark:bg-sky-950/30 px-4 py-3 text-xs text-sky-900 dark:text-sky-200">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Applications, fees, and RTO tests happen on the official government portal. Inform the office after completing a step so staff can update your tracker.
          </span>
        </div>
        {error && <ErrorBanner message={error} onRetry={load} />}
        {loading ? (
          <LoadingState label="Loading your licence journey..." />
        ) : !mine ? (
          <Card className="p-8 text-center text-sm text-slate-500">No licence record linked to your account yet.</Card>
        ) : (
          <Card className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-navy-800 pb-4">
              <div>
                <h2 className="text-lg font-bold text-navy-900 dark:text-white">{mine.learnerName} ({mine.learnerId})</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  LL: {mine.llNumber || 'Not issued'} · PDL Eligibility: {mine.pdlEligibilityDate ? formatDate(mine.pdlEligibilityDate) : 'Pending LL'}
                </p>
              </div>
              <Badge tone={mine.isCompleted ? 'emerald' : 'sky'}>
                {mine.isCompleted ? 'Completed' : 'In Progress'}
              </Badge>
            </div>

            <ol className="space-y-4">
              {mine.timeline.map((s) => (
                <li key={s.step} className="flex items-start gap-3">
                  <StepIcon state={s.state} />
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-navy-900 dark:text-white">
                        {s.step}. {s.label}
                      </p>
                      <Badge
                        tone={
                          s.state === 'done'
                            ? 'emerald'
                            : s.state === 'danger'
                            ? 'rose'
                            : s.state === 'warning'
                            ? 'amber'
                            : s.state === 'active'
                            ? 'teal'
                            : 'slate'
                        }
                      >
                        {s.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{s.detail}</p>
                  </div>
                </li>
              ))}
            </ol>

            {mine.notes && (
              <div className="rounded-lg bg-slate-50 dark:bg-navy-800/50 p-3 text-xs">
                <p className="text-slate-500 font-medium mb-0.5">Office Notes</p>
                <p className="text-slate-700 dark:text-slate-200">{mine.notes}</p>
              </div>
            )}
          </Card>
        )}
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Licence Management (LL + PDL + RTO Journey)"
        subtitle="Unified learner-wise tracking from LL application through PDL eligibility, RTO progress, and final DL issuance"
      />

      <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-sky-200 dark:border-sky-900/50 bg-sky-50 dark:bg-sky-950/30 px-4 py-3 text-xs text-sky-900 dark:text-sky-200">
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          Government applications, fee payments, RTO appointment booking, and driving tests happen outside FirstGear. This unified module tracks progress, auto-calculates PDL eligibility (+30 days), and flags LL expiry reminders.
        </span>
      </div>

      {/* Clickable Overview Stat Cards */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 mb-4">
          {statCards.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setFilter((prev) => (prev === s.key ? 'all' : s.key))}
              className={`rounded-xl border p-3 text-left transition shadow-sm ${
                filter === s.key
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 ring-1 ring-teal-500'
                  : 'border-slate-200 dark:border-navy-800 bg-white dark:bg-navy-900 hover:border-teal-400'
              }`}
            >
              <p className="text-[11px] font-medium text-slate-500 truncate">{s.label}</p>
              <p className={`text-2xl font-bold tabular-nums mt-0.5 ${s.tone}`}>{s.value}</p>
            </button>
          ))}
        </div>
      )}

      {/* Highlighted Action Alert: Eligible but not yet applied for PDL */}
      {data && data.summary.eligibleNotAppliedPdl > 0 && (
        <button
          type="button"
          onClick={() => setFilter('eligible_not_applied')}
          className="mb-4 w-full flex items-center justify-between gap-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-left text-xs text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 transition"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <b>{data.summary.eligibleNotAppliedPdl} learner(s)</b> have completed the 30-day waiting period and are eligible for PDL but have not submitted a PDL application yet.
            </span>
          </span>
          <span className="font-semibold underline shrink-0">View</span>
        </button>
      )}

      {/* Search & Filter Bar */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="w-full sm:w-72">
          <Input
            label="Search Learner"
            placeholder="Search by ID or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <Select
            label="Filter Stage"
            value={filter}
            onChange={(e) => setFilter(e.target.value as FilterKey)}
          >
            <option value="all">All Learners ({data?.summary.totalLearners ?? 0})</option>
            <option value="ll_pending">LL Pending</option>
            <option value="ll_issued">LL Issued</option>
            <option value="eligible_pdl">Eligible for PDL</option>
            <option value="eligible_not_applied">Eligible — PDL Not Applied</option>
            <option value="pdl_pending">PDL Pending</option>
            <option value="rto_updates">RTO Progress Recorded</option>
            <option value="expiring">LL Expiring / Expired</option>
            <option value="completed">Completed (DL Issued)</option>
          </Select>
          {filter !== 'all' && (
            <Button variant="ghost" size="sm" onClick={() => setFilter('all')}>Clear</Button>
          )}
        </div>
      </div>

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading || !data ? (
        <LoadingState label="Loading learner licence journeys..." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Learner</th>
                  <th className="px-4 py-3 text-left">LL Status</th>
                  <th className="px-4 py-3 text-left">LL Issue / Expiry</th>
                  <th className="px-4 py-3 text-left">PDL Eligibility (+30d)</th>
                  <th className="px-4 py-3 text-left">PDL Status</th>
                  <th className="px-4 py-3 text-left">RTO Progress</th>
                  <th className="px-4 py-3 text-center">Final DL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                      No learners match this filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => (
                    <tr
                      key={row.learnerId}
                      onClick={() => openLearner(row)}
                      className={`cursor-pointer transition hover:bg-slate-50 dark:hover:bg-navy-800/50 ${
                        row.eligibleNotApplied ? 'bg-amber-50/40 dark:bg-amber-950/10' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy-900 dark:text-white flex items-center gap-1.5">
                          {row.learnerName}
                          {row.eligibleNotApplied && (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                          )}
                        </p>
                        <p className="text-xs text-slate-500">{row.learnerId}{row.llNumber ? ` · LL ${row.llNumber}` : ''}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            row.llStatus === 'Issued'
                              ? 'teal'
                              : row.llStatus === 'Expired'
                              ? 'rose'
                              : row.llStatus === 'Expiring Soon'
                              ? 'amber'
                              : 'slate'
                          }
                        >
                          {row.llStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        <p>{row.llIssueDate ? formatDate(row.llIssueDate) : '—'}</p>
                        <p className={row.eligibilityState === 'expired' ? 'text-rose-600 font-semibold' : 'text-slate-500'}>
                          Exp: {row.effectiveExpiryDate ? formatDate(row.effectiveExpiryDate) : '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        {row.pdlEligibilityDate ? (
                          <div>
                            <p className="font-medium">{formatDate(row.pdlEligibilityDate)}</p>
                            {row.eligibleNotApplied && (
                              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">Apply PDL</p>
                            )}
                          </div>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-200">
                        {row.pdlStatus}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {row.rtoLabel !== '—' ? (
                          <div>
                            <Badge tone={row.rtoLabel === 'Passed' ? 'emerald' : row.rtoLabel === 'Retest Needed' ? 'amber' : 'sky'}>
                              {row.rtoLabel}
                            </Badge>
                            {row.nextTestDate && (
                              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{formatDate(row.nextTestDate)}</p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {row.isCompleted ? (
                          <Badge tone="emerald">Completed</Badge>
                        ) : row.llIssueDate || row.stage !== 'documents_pending' ? (
                          <Badge tone="sky">Pending</Badge>
                        ) : (
                          <Badge tone="slate">Not Started</Badge>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Individual Learner 6-Stage Chronological Journey Modal */}
      <Modal
        open={!!selected}
        title={selected ? `${selected.learnerName} (${selected.learnerId}) — Licensing Journey` : 'Licensing Journey'}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4">
            {/* 6-Stage Timeline */}
            <ol className="space-y-2.5 rounded-xl border border-slate-200 dark:border-navy-800 bg-slate-50/70 dark:bg-navy-900/50 p-3.5">
              {selected.timeline.map((s) => (
                <li key={s.step} className="flex items-start gap-2.5">
                  <StepIcon state={s.state} />
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-navy-900 dark:text-white">
                        {s.step}. {s.label}
                      </span>
                      <Badge
                        tone={
                          s.state === 'done'
                            ? 'emerald'
                            : s.state === 'danger'
                            ? 'rose'
                            : s.state === 'warning'
                            ? 'amber'
                            : s.state === 'active'
                            ? 'teal'
                            : 'slate'
                        }
                      >
                        {s.status}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{s.detail}</p>
                  </div>
                </li>
              ))}
            </ol>

            {isStaff ? (
              <form onSubmit={handleSave} className="space-y-3 border-t border-slate-200 dark:border-navy-800 pt-3">
                <Select
                  label="Current Journey Stage"
                  value={form.stage}
                  onChange={(e) => setForm({ ...form, stage: e.target.value })}
                >
                  {STAGE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="LL Number"
                    placeholder="MH12-2026-..."
                    value={form.llNumber}
                    onChange={(e) => setForm({ ...form, llNumber: e.target.value })}
                  />
                  <Input
                    label="LL Issue Date"
                    type="date"
                    value={form.llIssueDate}
                    onChange={(e) => setForm({ ...form, llIssueDate: e.target.value })}
                  />
                </div>

                <Input
                  label="LL Expiry Date (blank = auto +6 months)"
                  type="date"
                  value={form.llRecordedExpiryDate}
                  onChange={(e) => setForm({ ...form, llRecordedExpiryDate: e.target.value })}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="RTO Reference (if provided)"
                    placeholder="RTO-MH12-..."
                    value={form.rtoReference}
                    onChange={(e) => setForm({ ...form, rtoReference: e.target.value })}
                  />
                  <Input
                    label="RTO Appointment / Test Date"
                    type="date"
                    value={form.nextTestDate}
                    onChange={(e) => setForm({ ...form, nextTestDate: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Final DL Number (marks Completed)"
                    placeholder="MH12-DL-..."
                    value={form.permanentLicenceNumber}
                    onChange={(e) => setForm({ ...form, permanentLicenceNumber: e.target.value })}
                  />
                  <Input
                    label="DL Issue Date"
                    type="date"
                    value={form.permanentIssueDate}
                    onChange={(e) => setForm({ ...form, permanentIssueDate: e.target.value })}
                  />
                </div>

                <Textarea
                  label="Notes (optional)"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />

                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" type="button" onClick={() => setSelected(null)}>Cancel</Button>
                  <Button type="submit" loading={saving}>Save Progress</Button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between pt-2">
                <p className="text-xs text-slate-400 italic">Read-only view — Office Staff updates licensing progress.</p>
                <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
