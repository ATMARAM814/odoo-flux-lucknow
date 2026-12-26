import React, { useEffect, useState } from 'react';
import { CalendarPlus, CheckCircle2, ClipboardCheck, GraduationCap, Trash2, Users } from 'lucide-react';
import { apiRequest } from '../../../shared/api';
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

interface ScheduledTest {
  id: string;
  learnerId: string;
  learnerName: string;
  testType: 'theory' | 'mcq' | 'road_signs';
  testTypeLabel: string;
  scheduledDate: string;
  status: string;
  scorePercent: number | null;
  notes: string | null;
}

interface LearnerOverviewRow {
  learnerId: string;
  name: string;
  phone: string | null;
  email: string | null;
  loginEmail?: string | null;
  hasAccount?: boolean;
  documentStatus: string | null;
  totalAttempts: number;
  latestScorePercent: number;
  bestScorePercent: number;
  readinessStatus: 'ready' | 'needs_prep' | 'not_attempted';
  activeScheduledTest: ScheduledTest | null;
  scheduledHistory: ScheduledTest[];
}

interface OverviewResponse {
  thresholdPercent: number;
  summary: {
    totalLearners: number;
    readyForTheory: number;
    scheduledCount: number;
    completedCount: number;
  };
  learners: LearnerOverviewRow[];
}

export function MockTestManagerPage() {
  const toast = useToast();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [thresholdInput, setThresholdInput] = useState('80');

  const [scheduleTarget, setScheduleTarget] = useState<LearnerOverviewRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    testType: 'mcq' as 'theory' | 'mcq' | 'road_signs',
    scheduledDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<OverviewResponse>('/support/mock-tests/scheduled-overview');
      setData(res);
      setThresholdInput(String(res.thresholdPercent));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load learners & test schedules');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openSchedule = (row: LearnerOverviewRow) => {
    setScheduleTarget(row);
    setForm({
      testType: 'mcq',
      scheduledDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      notes: '',
    });
  };

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleTarget) return;
    setSubmitting(true);
    try {
      await apiRequest('/support/mock-tests/scheduled', {
        method: 'POST',
        body: JSON.stringify({
          learnerId: scheduleTarget.learnerId,
          testType: form.testType,
          scheduledDate: form.scheduledDate,
          notes: form.notes.trim() || null,
        }),
      });
      toast.push(
        `Scheduled ${form.testType === 'theory' ? 'Theory' : form.testType === 'road_signs' ? 'Road Signs' : 'MCQ'} test for ${scheduleTarget.name}`,
        'success',
      );
      setScheduleTarget(null);
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to schedule test', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (t: ScheduledTest) => {
    try {
      await apiRequest(`/support/mock-tests/scheduled/${t.id}`, { method: 'DELETE' });
      toast.push(`Cancelled scheduled test for ${t.learnerName}`, 'success');
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to cancel test', 'error');
    }
  };

  const handleSaveThreshold = async () => {
    try {
      await apiRequest('/support/readiness/threshold', {
        method: 'PATCH',
        body: JSON.stringify({ thresholdPercent: Number(thresholdInput) }),
      });
      toast.push(`Readiness threshold updated to ${thresholdInput}%`, 'success');
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to update threshold', 'error');
    }
  };

  const filtered = (data?.learners || []).filter((l) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return l.learnerId.toLowerCase().includes(q) || l.name.toLowerCase().includes(q);
  });

  return (
    <div>
      <PageHeader
        title="Mock Tests & Theory Readiness"
        subtitle="Schedule Theory, MCQ, or Road Signs mock tests for learners and track their readiness live"
      />

      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
          <StatCard label="Total Learners" value={data.summary.totalLearners} icon={<Users className="h-5 w-5" />} tone="navy" />
          <StatCard label="Ready for Theory" value={data.summary.readyForTheory} sub={`≥ ${data.thresholdPercent}% best score`} icon={<GraduationCap className="h-5 w-5" />} tone="emerald" />
          <StatCard label="Scheduled Tests" value={data.summary.scheduledCount} icon={<CalendarPlus className="h-5 w-5" />} tone="amber" />
          <StatCard label="Completed Tests" value={data.summary.completedCount} icon={<CheckCircle2 className="h-5 w-5" />} tone="teal" />
        </div>
      )}

      <Card className="p-4 mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="w-full sm:w-72">
          <Input
            label="Search Learner"
            placeholder="Search by ID or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-end gap-2">
          <div className="w-36">
            <Input
              label="Readiness Pass (%)"
              type="number"
              min="1"
              max="100"
              value={thresholdInput}
              onChange={(e) => setThresholdInput(e.target.value)}
            />
          </div>
          <Button variant="outline" onClick={handleSaveThreshold}>Save Threshold</Button>
        </div>
      </Card>

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading || !data ? (
        <LoadingState label="Loading all learners & readiness scores..." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Learner</th>
                  <th className="px-4 py-3 text-center">Attempts</th>
                  <th className="px-4 py-3 text-center">Latest / Best</th>
                  <th className="px-4 py-3 text-left">Theory Readiness</th>
                  <th className="px-4 py-3 text-left">Scheduled Test</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                {filtered.map((l) => (
                  <tr key={l.learnerId} className="align-middle">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy-900 dark:text-white flex items-center gap-1.5">
                        {l.name}
                        {l.hasAccount ? (
                          <Badge tone="emerald">Account Linked</Badge>
                        ) : (
                          <Badge tone="slate">No Login</Badge>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        {l.learnerId}
                        {l.loginEmail ? ` · ${l.loginEmail}` : l.phone ? ` · ${l.phone}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">{l.totalAttempts}</td>
                    <td className="px-4 py-3 text-center tabular-nums font-medium">
                      {l.totalAttempts > 0 ? `${l.latestScorePercent}% / ${l.bestScorePercent}%` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {l.readinessStatus === 'ready' ? (
                        <Badge tone="emerald">Ready for Theory</Badge>
                      ) : l.readinessStatus === 'needs_prep' ? (
                        <Badge tone="amber">Needs More Prep</Badge>
                      ) : (
                        <Badge tone="slate">Not Attempted</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {l.activeScheduledTest ? (
                        <div className="space-y-0.5">
                          <Badge tone="teal">{l.activeScheduledTest.testTypeLabel}</Badge>
                          <p className="text-slate-500 tabular-nums">Due: {formatDate(l.activeScheduledTest.scheduledDate)}</p>
                        </div>
                      ) : l.scheduledHistory[0]?.status === 'completed' ? (
                        <div className="space-y-0.5">
                          <Badge tone="emerald">Completed ({l.scheduledHistory[0].scorePercent ?? 0}%)</Badge>
                          <p className="text-slate-500">{l.scheduledHistory[0].testTypeLabel}</p>
                        </div>
                      ) : (
                        <span className="text-slate-400">None scheduled</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      <Button size="sm" onClick={() => openSchedule(l)}>
                        <CalendarPlus className="h-3.5 w-3.5" /> Schedule Test
                      </Button>
                      {l.activeScheduledTest && (
                        <Button size="sm" variant="ghost" onClick={() => handleCancel(l.activeScheduledTest!)} title="Cancel scheduled test">
                          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={!!scheduleTarget}
        title={scheduleTarget ? `Schedule Mock Test — ${scheduleTarget.name} (${scheduleTarget.learnerId})` : 'Schedule Test'}
        onClose={() => setScheduleTarget(null)}
      >
        <form onSubmit={handleSchedule} className="space-y-3.5">
          <Select
            label="Test Type"
            value={form.testType}
            onChange={(e) => setForm({ ...form, testType: e.target.value as 'theory' | 'mcq' | 'road_signs' })}
          >
            <option value="mcq">Full MCQ Practice (All 10 questions)</option>
            <option value="theory">Theory — Traffic Rules, Safety &amp; Right of Way (6 questions)</option>
            <option value="road_signs">Road Signs Recognition (4 questions)</option>
          </Select>

          <Input
            label="Scheduled Date"
            type="date"
            min={new Date().toISOString().slice(0, 10)}
            value={form.scheduledDate}
            onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
            required
          />

          <Textarea
            label="Instructions (optional)"
            placeholder="e.g. Complete before Friday practical session"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setScheduleTarget(null)}>Cancel</Button>
            <Button type="submit" loading={submitting}>
              <ClipboardCheck className="h-4 w-4" /> Schedule Test
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
