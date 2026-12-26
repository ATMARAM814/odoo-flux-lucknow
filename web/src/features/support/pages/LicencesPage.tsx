import React, { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, FileCheck2, Info, Users } from 'lucide-react';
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
  StatCard,
  Textarea,
} from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface LicenceRow {
  learnerId: string;
  learnerName: string;
  phone: string | null;
  email: string | null;
  caseId: string | null;
  stage: string;
  llStatus: string;
  pdlStatus: string;
  isCompleted: boolean;
  isExistingLlHolder: boolean;
  llNumber: string | null;
  llIssueDate: string | null;
  llRecordedExpiryDate: string | null;
  pdlEligibilityDate: string | null;
  effectiveExpiryDate: string | null;
  daysRemainingWaiting: number | null;
  daysRemainingExpiry: number | null;
  eligibilityState: string;
  rtoReference: string | null;
  permanentLicenceNumber: string | null;
  permanentIssueDate: string | null;
  notes: string | null;
}

interface OverviewResponse {
  summary: {
    totalLearners: number;
    llIssued: number;
    eligibleForPdl: number;
    expiringOrExpired: number;
    completed: number;
  };
  learners: LicenceRow[];
}

const STAGE_OPTIONS = [
  { value: 'documents_pending', label: 'Not Started / Docs Pending' },
  { value: 'documents_collected', label: 'Documents Collected' },
  { value: 'll_application', label: 'LL Applied (Gov Portal)' },
  { value: 'll_test_scheduled', label: 'LL Test Scheduled' },
  { value: 'll_issued', label: 'LL Issued' },
  { value: 'waiting_period', label: 'LL Waiting Period (30 days)' },
  { value: 'eligible_for_test', label: 'Eligible for PDL' },
  { value: 'driving_test_scheduled', label: 'PDL Applied / Test Scheduled' },
  { value: 'driving_test_failed', label: 'PDL Retest Needed' },
  { value: 'driving_test_passed', label: 'PDL Test Passed (Awaiting Issue)' },
  { value: 'permanent_licence_issued', label: 'Completed (PDL Issued)' },
];

export function LicencesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isStaff = user?.role === 'staff';

  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<LicenceRow | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    stage: 'documents_pending',
    llNumber: '',
    llIssueDate: '',
    llRecordedExpiryDate: '',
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load licence records');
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
      const hasPdl = Boolean(form.permanentLicenceNumber.trim() && form.permanentIssueDate);
      await apiRequest(`/support/licences/${selected.learnerId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stage: hasPdl ? 'permanent_licence_issued' : form.stage,
          llNumber: form.llNumber.trim() || null,
          llIssueDate: form.llIssueDate || null,
          llRecordedExpiryDate: form.llRecordedExpiryDate || null,
          permanentLicenceNumber: form.permanentLicenceNumber.trim() || null,
          permanentIssueDate: form.permanentIssueDate || null,
          notes: form.notes.trim() || null,
        }),
      });
      toast.push(
        hasPdl
          ? `${selected.learnerName}'s licence journey marked Completed`
          : `Updated licence progress for ${selected.learnerName}`,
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

  const filtered = (data?.learners || []).filter((l) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return l.learnerId.toLowerCase().includes(q) || l.learnerName.toLowerCase().includes(q);
  });

  const computedPdlDate = (() => {
    const src = isStaff ? form.llIssueDate : selected?.llIssueDate;
    if (!src) return null;
    const d = new Date(`${src}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  })();

  return (
    <div>
      <PageHeader
        title="Licence Management (LL & PDL Tracking)"
        subtitle="Track Learner's Licence (LL) and Permanent Driving Licence (PDL) progress. Click any learner to view full details."
      />

      <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-sky-200 dark:border-sky-900/50 bg-sky-50 dark:bg-sky-950/30 px-4 py-3 text-xs text-sky-900 dark:text-sky-200">
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          Learners apply for LL and PDL on the official government portal. Government fee payments and RTO tests happen outside FirstGear — this module tracks progress and expiry reminders only.
        </span>
      </div>

      {data && user?.role !== 'learner' && user?.role !== 'parent' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
          <StatCard label="Total Learners" value={data.summary.totalLearners} icon={<Users className="h-5 w-5" />} tone="navy" />
          <StatCard label="LL Issued" value={data.summary.llIssued} icon={<FileCheck2 className="h-5 w-5" />} tone="teal" />
          <StatCard label="Eligible for PDL" value={data.summary.eligibleForPdl} sub="30+ days after LL" icon={<CalendarClock className="h-5 w-5" />} tone="amber" />
          <StatCard label="Completed (PDL)" value={data.summary.completed} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
        </div>
      )}

      {user?.role !== 'learner' && user?.role !== 'parent' && (
        <div className="mb-4 max-w-xs">
          <Input
            label="Search Learner"
            placeholder="Search by ID or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading || !data ? (
        <LoadingState label="Loading licence records..." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Learner</th>
                  <th className="px-4 py-3 text-left">LL Status</th>
                  <th className="px-4 py-3 text-left">LL Expiry</th>
                  <th className="px-4 py-3 text-left">PDL Eligibility (+30d)</th>
                  <th className="px-4 py-3 text-left">PDL Status</th>
                  <th className="px-4 py-3 text-center">Progress</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                {filtered.map((row) => (
                  <tr
                    key={row.learnerId}
                    onClick={() => openLearner(row)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-navy-800/50 transition"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy-900 dark:text-white">{row.learnerName}</p>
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
                      {row.effectiveExpiryDate ? formatDate(row.effectiveExpiryDate) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums">
                      {row.pdlEligibilityDate ? formatDate(row.pdlEligibilityDate) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-200">
                      {row.pdlStatus}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {row.isCompleted ? (
                        <Badge tone="emerald">Completed</Badge>
                      ) : row.llIssueDate || row.stage !== 'documents_pending' ? (
                        <Badge tone="sky">In Progress</Badge>
                      ) : (
                        <Badge tone="slate">Not Started</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Learner Licence Detail / Office Staff Update Modal */}
      <Modal
        open={!!selected}
        title={selected ? `${selected.learnerName} (${selected.learnerId}) — Licence Progress` : 'Licence Details'}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-lg bg-slate-50 dark:bg-navy-800/60 p-3">
                <p className="text-slate-500">LL Status</p>
                <p className="font-semibold mt-0.5">{selected.llStatus}</p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-navy-800/60 p-3">
                <p className="text-slate-500">PDL Eligibility (+30d)</p>
                <p className="font-semibold mt-0.5 tabular-nums">{computedPdlDate ? formatDate(computedPdlDate) : '—'}</p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-navy-800/60 p-3">
                <p className="text-slate-500">Overall Journey</p>
                <p className="font-semibold mt-0.5">{selected.isCompleted ? 'Completed' : 'In Progress'}</p>
              </div>
            </div>

            {isStaff ? (
              <form onSubmit={handleSave} className="space-y-3 border-t border-slate-200 dark:border-navy-800 pt-3">
                <Select
                  label="Application Stage"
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
                  label="LL Expiry Date (leave blank for auto +6 months)"
                  type="date"
                  value={form.llRecordedExpiryDate}
                  onChange={(e) => setForm({ ...form, llRecordedExpiryDate: e.target.value })}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <Input
                    label="PDL Number (marks Completed)"
                    placeholder="MH12-DL-..."
                    value={form.permanentLicenceNumber}
                    onChange={(e) => setForm({ ...form, permanentLicenceNumber: e.target.value })}
                  />
                  <Input
                    label="PDL Issue Date"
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
              <div className="space-y-3 text-xs border-t border-slate-200 dark:border-navy-800 pt-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-slate-500">LL Number</p>
                    <p className="font-semibold mt-0.5">{selected.llNumber || 'Not issued'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">LL Issue Date</p>
                    <p className="font-semibold mt-0.5 tabular-nums">{formatDate(selected.llIssueDate)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">LL Expiry Date</p>
                    <p className="font-semibold mt-0.5 tabular-nums">{formatDate(selected.effectiveExpiryDate)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">PDL Status</p>
                    <p className="font-semibold mt-0.5">{selected.pdlStatus}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">PDL Number</p>
                    <p className="font-semibold mt-0.5">{selected.permanentLicenceNumber || 'Not issued yet'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">PDL Issue Date</p>
                    <p className="font-semibold mt-0.5 tabular-nums">{formatDate(selected.permanentIssueDate)}</p>
                  </div>
                </div>
                {selected.notes && (
                  <div className="rounded-lg bg-slate-50 dark:bg-navy-800/50 p-3">
                    <p className="text-slate-500 mb-0.5">Notes</p>
                    <p className="text-slate-700 dark:text-slate-200">{selected.notes}</p>
                  </div>
                )}
                <p className="text-slate-400 italic">Read-only view — Office Staff updates licence progress.</p>
                <div className="flex justify-end">
                  <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
