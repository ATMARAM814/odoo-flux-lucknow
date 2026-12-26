import React, { useEffect, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  GraduationCap,
  Lock,
  Play,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useLiveSync } from '../../../shared/useLiveSync';
import { apiRequest } from '../../../shared/api';
import { formatDate, formatDateTime } from '../../../shared/types';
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

const getTodayIst = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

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
  isEnrolled?: boolean;
  enrolledCourses?: string[];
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
    liveCount?: number;
    completedCount: number;
  };
  learners: LearnerOverviewRow[];
}

interface AdminQuestion {
  id: string;
  category: 'road_signs' | 'traffic_rules' | 'safety' | 'right_of_way';
  questionText: string;
  signCode: string | null;
  options: string[];
  correctIndex: number;
  explanation: string;
  isActive: boolean;
}

interface ResultRow {
  attemptId: string;
  learnerId: string;
  learnerName: string;
  totalQuestions: number;
  correctCount: number;
  scorePercent: number;
  thresholdUsed: number;
  outcome: 'pass' | 'fail';
  status: string;
  createdAt: string | null;
}

export function MockTestManagerPage() {
  const toast = useToast();
  const [tab, setTab] = useState<'scheduled' | 'questions' | 'results'>('scheduled');

  const [data, setData] = useState<OverviewResponse | null>(null);
  const [questions, setQuestions] = useState<AdminQuestion[]>([]);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState('');
  const [thresholdInput, setThresholdInput] = useState('80');

  const [scheduleTarget, setScheduleTarget] = useState<LearnerOverviewRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    testType: 'mcq' as 'theory' | 'mcq' | 'road_signs',
    scheduledDate: getTodayIst(),
    notes: '',
  });

  const [qModalOpen, setQModalOpen] = useState(false);
  const [editingQ, setEditingQ] = useState<AdminQuestion | null>(null);
  const [qForm, setQForm] = useState({
    category: 'traffic_rules' as AdminQuestion['category'],
    questionText: '',
    signCode: '',
    opt0: '',
    opt1: '',
    opt2: '',
    opt3: '',
    correctIndex: 0,
    explanation: '',
    isActive: true,
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, qs, rs] = await Promise.allSettled([
        apiRequest<OverviewResponse>('/support/mock-tests/scheduled-overview'),
        apiRequest<AdminQuestion[]>('/support/mock-tests/questions/admin'),
        apiRequest<ResultRow[]>('/support/mock-tests/results'),
      ]);
      if (ov.status === 'fulfilled') {
        setData(ov.value);
        setThresholdInput(String(ov.value.thresholdPercent));
      } else {
        setError(ov.reason instanceof Error ? ov.reason.message : 'Failed to load scheduled tests');
      }
      if (qs.status === 'fulfilled') setQuestions(qs.value);
      if (rs.status === 'fulfilled') setResults(rs.value);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useLiveSync(
    () => {
      if (!scheduleTarget && !qModalOpen && !submitting) load();
    },
    { intervalMs: 30_000, matchPrefixes: ['/support/mock-tests'] }
  );

  const openSchedule = (row: LearnerOverviewRow) => {
    if (row.isEnrolled === false) {
      toast.push('Cannot schedule a test: learner is not enrolled in any course.', 'error');
      return;
    }
    setScheduleTarget(row);
    setForm({ testType: 'mcq', scheduledDate: getTodayIst(), notes: '' });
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
      toast.push(`Scheduled mock test for ${scheduleTarget.name}`, 'success');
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

  const handleStartExam = async (t: ScheduledTest) => {
    try {
      await apiRequest(`/support/mock-tests/scheduled/${t.id}/start`, { method: 'POST' });
      toast.push(`Unlocked & started exam for ${t.learnerName}. Student can now begin!`, 'success');
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to start exam', 'error');
    }
  };

  const handleLockExam = async (t: ScheduledTest) => {
    try {
      await apiRequest(`/support/mock-tests/scheduled/${t.id}/lock`, { method: 'POST' });
      toast.push(`Locked exam for ${t.learnerName}`, 'info');
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to lock exam', 'error');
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

  const openNewQuestion = () => {
    setEditingQ(null);
    setQForm({
      category: 'traffic_rules',
      questionText: '',
      signCode: '',
      opt0: '',
      opt1: '',
      opt2: '',
      opt3: '',
      correctIndex: 0,
      explanation: '',
      isActive: true,
    });
    setQModalOpen(true);
  };

  const openEditQuestion = (q: AdminQuestion) => {
    setEditingQ(q);
    setQForm({
      category: q.category,
      questionText: q.questionText,
      signCode: q.signCode || '',
      opt0: q.options[0] || '',
      opt1: q.options[1] || '',
      opt2: q.options[2] || '',
      opt3: q.options[3] || '',
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      isActive: q.isActive,
    });
    setQModalOpen(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const options = [qForm.opt0, qForm.opt1, qForm.opt2, qForm.opt3].map((s) => s.trim()).filter(Boolean);
    if (!qForm.questionText.trim() || options.length < 2) {
      toast.push('Enter a question and at least 2 options.', 'error');
      return;
    }
    if (qForm.correctIndex >= options.length) {
      toast.push('Correct answer index must match an existing option.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        category: qForm.category,
        questionText: qForm.questionText.trim(),
        signCode: qForm.signCode.trim() || null,
        options,
        correctIndex: qForm.correctIndex,
        explanation: qForm.explanation.trim(),
        isActive: qForm.isActive,
      };
      if (editingQ) {
        await apiRequest(`/support/mock-tests/questions/${editingQ.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast.push(`Updated question ${editingQ.id}`, 'success');
      } else {
        await apiRequest('/support/mock-tests/questions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.push('Added question to bank', 'success');
      }
      setQModalOpen(false);
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to save question', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const exportResultsCsv = () => {
    const header = ['Attempt ID', 'Learner ID', 'Learner Name', 'Correct', 'Total', 'Score %', 'Pass %', 'Outcome', 'Date'];
    const rows = filteredResults.map((r) => [
      r.attemptId,
      r.learnerId,
      r.learnerName,
      r.correctCount,
      r.totalQuestions,
      r.scorePercent,
      r.thresholdUsed,
      r.outcome.toUpperCase(),
      r.createdAt || '',
    ]);
    const csv = [header, ...rows].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `firstgear-mock-results-${getTodayIst()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const filteredLearners = (data?.learners || []).filter((l) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return l.learnerId.toLowerCase().includes(q) || l.name.toLowerCase().includes(q) || (l.loginEmail || '').toLowerCase().includes(q);
  });

  const filteredResults = results.filter((r) => {
    if (outcomeFilter && r.outcome !== outcomeFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return r.learnerId.toLowerCase().includes(q) || r.learnerName.toLowerCase().includes(q) || r.attemptId.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Mock Test Management"
        subtitle="Schedule exams, manage the question bank, and monitor student results & theory readiness."
      />

      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Total Learners" value={data.summary.totalLearners} icon={<Users className="h-5 w-5" />} tone="navy" />
          <StatCard label="Ready for Theory" value={data.summary.readyForTheory} sub={`≥ ${data.thresholdPercent}% best score`} icon={<GraduationCap className="h-5 w-5" />} tone="emerald" />
          <StatCard label="Scheduled / Live" value={data.summary.scheduledCount} sub={`${data.summary.liveCount ?? 0} live now`} icon={<CalendarPlus className="h-5 w-5" />} tone="amber" />
          <StatCard label="Completed Attempts" value={results.length} icon={<CheckCircle2 className="h-5 w-5" />} tone="teal" />
        </div>
      )}

      {/* 3 Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-navy-800 pb-2">
        {[
          ['scheduled', 'Scheduled Tests'],
          ['questions', `Question Bank (${questions.length})`],
          ['results', `Results & Attempts (${results.length})`],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key as typeof tab)}
            className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
              tab === key
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading ? (
        <LoadingState label="Loading mock test management..." />
      ) : tab === 'scheduled' && data ? (
        <>
          <Card className="p-4 flex flex-wrap items-end justify-between gap-3">
            <div className="w-full sm:w-72">
              <Input label="Search Student" placeholder="ID, name, or email..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="flex items-end gap-2">
              <div className="w-36">
                <Input label="Pass Threshold (%)" type="number" min="1" max="100" value={thresholdInput} onChange={(e) => setThresholdInput(e.target.value)} />
              </div>
              <Button variant="outline" onClick={handleSaveThreshold}>Save Threshold</Button>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Learner</th>
                    <th className="px-4 py-3 text-center">Attempts</th>
                    <th className="px-4 py-3 text-center">Latest / Best</th>
                    <th className="px-4 py-3 text-left">Readiness</th>
                    <th className="px-4 py-3 text-left">Scheduled Test</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                  {filteredLearners.map((l) => (
                    <tr key={l.learnerId}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy-900 dark:text-white">{l.name}</p>
                        <p className="text-xs text-slate-500">{l.learnerId}{l.loginEmail ? ` · ${l.loginEmail}` : ''}</p>
                      </td>
                      <td className="px-4 py-3 text-center tabular-nums">{l.totalAttempts}</td>
                      <td className="px-4 py-3 text-center tabular-nums font-medium">
                        {l.totalAttempts > 0 ? `${l.latestScorePercent}% / ${l.bestScorePercent}%` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={l.readinessStatus === 'ready' ? 'emerald' : l.readinessStatus === 'needs_prep' ? 'amber' : 'slate'}>
                          {l.readinessStatus === 'ready' ? 'Ready' : l.readinessStatus === 'needs_prep' ? 'Needs Prep' : 'Not Attempted'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {l.activeScheduledTest ? (
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone="teal">{l.activeScheduledTest.testTypeLabel}</Badge>
                              {l.activeScheduledTest.status === 'started' ? (
                                <Badge tone="emerald">LIVE</Badge>
                              ) : (
                                <Badge tone="amber">Locked</Badge>
                              )}
                            </div>
                            <p className="text-slate-500 mt-0.5 tabular-nums">Due: {formatDate(l.activeScheduledTest.scheduledDate)}</p>
                          </div>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        {l.activeScheduledTest?.status === 'scheduled' && (
                          <Button size="sm" onClick={() => handleStartExam(l.activeScheduledTest!)} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                            <Play className="h-3.5 w-3.5" /> Start Exam
                          </Button>
                        )}
                        {l.activeScheduledTest?.status === 'started' && (
                          <Button size="sm" variant="outline" onClick={() => handleLockExam(l.activeScheduledTest!)}>
                            <Lock className="h-3.5 w-3.5" /> Lock
                          </Button>
                        )}
                        {l.isEnrolled === false ? (
                          <Badge tone="slate">Not Enrolled</Badge>
                        ) : (
                          <Button size="sm" variant={l.activeScheduledTest ? 'outline' : 'primary'} onClick={() => openSchedule(l)}>
                            <CalendarPlus className="h-3.5 w-3.5" /> {l.readinessStatus === 'needs_prep' ? 'Retest' : 'Schedule Test'}
                          </Button>
                        )}
                        {l.activeScheduledTest && (
                          <Button size="sm" variant="ghost" onClick={() => handleCancel(l.activeScheduledTest!)} title="Cancel">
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
        </>
      ) : tab === 'questions' ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={openNewQuestion}><Plus className="h-4 w-4" /> Add Question</Button>
          </div>
          <div className="space-y-3">
            {questions.map((q) => (
              <Card key={q.id} className="p-4 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-[240px]">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-400">{q.id}</span>
                    <Badge tone="navy">{q.category.replace('_', ' ')}</Badge>
                    {q.signCode && <Badge tone="teal">{q.signCode}</Badge>}
                    {!q.isActive && <Badge tone="rose">Inactive</Badge>}
                  </div>
                  <p className="font-semibold text-sm text-navy-900 dark:text-white">{q.questionText}</p>
                  <p className="text-xs text-emerald-700">Answer: <strong>{q.options[q.correctIndex]}</strong></p>
                  <p className="text-xs text-slate-500">{q.explanation}</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => openEditQuestion(q)}>
                  <Edit3 className="h-3.5 w-3.5" /> Edit
                </Button>
              </Card>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <Card className="p-4 flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap gap-3 items-end">
              <div className="w-64">
                <Input label="Search" placeholder="Student ID, name, attempt..." value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <div className="w-40">
                <Select label="Outcome" value={outcomeFilter} onChange={(e) => setOutcomeFilter(e.target.value)}>
                  <option value="">All</option>
                  <option value="pass">Pass</option>
                  <option value="fail">Fail</option>
                </Select>
              </div>
            </div>
            <Button variant="outline" onClick={exportResultsCsv} disabled={filteredResults.length === 0}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          </Card>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Attempt ID</th>
                    <th className="px-4 py-3 text-left">Student</th>
                    <th className="px-4 py-3 text-center">Marks</th>
                    <th className="px-4 py-3 text-center">Score %</th>
                    <th className="px-4 py-3 text-left">Outcome</th>
                    <th className="px-4 py-3 text-left">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                  {filteredResults.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No results recorded yet.</td></tr>
                  ) : filteredResults.map((r) => (
                    <tr key={r.attemptId}>
                      <td className="px-4 py-3 font-semibold">{r.attemptId}</td>
                      <td className="px-4 py-3">{r.learnerName} <span className="text-xs text-slate-500">({r.learnerId})</span></td>
                      <td className="px-4 py-3 text-center tabular-nums">{r.correctCount}/{r.totalQuestions}</td>
                      <td className="px-4 py-3 text-center font-bold tabular-nums">{r.scorePercent}%</td>
                      <td className="px-4 py-3"><Badge tone={r.outcome === 'pass' ? 'emerald' : 'rose'}>{r.outcome.toUpperCase()}</Badge></td>
                      <td className="px-4 py-3 text-xs text-slate-500 tabular-nums">{r.createdAt ? formatDateTime(r.createdAt) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Schedule Mock Test Modal */}
      <Modal
        open={!!scheduleTarget}
        title={scheduleTarget ? `Schedule Mock Test — ${scheduleTarget.name} (${scheduleTarget.learnerId})` : 'Schedule Test'}
        onClose={() => setScheduleTarget(null)}
      >
        <form onSubmit={handleSchedule} className="space-y-3.5">
          <Select label="Test Category" value={form.testType} onChange={(e) => setForm({ ...form, testType: e.target.value as any })}>
            <option value="mcq">Full MCQ Practice</option>
            <option value="theory">Theory — Traffic Rules &amp; Safety</option>
            <option value="road_signs">Road Signs Recognition</option>
          </Select>
          <Input label="Examination Date (IST)" type="date" min={getTodayIst()} value={form.scheduledDate} onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })} required />
          <Textarea label="Instructions (optional)" placeholder="e.g. Complete before Friday practical session" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setScheduleTarget(null)}>Cancel</Button>
            <Button type="submit" loading={submitting}><ClipboardCheck className="h-4 w-4" /> Schedule Test</Button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Question Modal */}
      <Modal open={qModalOpen} title={editingQ ? `Edit Question ${editingQ.id}` : 'Add Question to Bank'} onClose={() => setQModalOpen(false)}>
        <form onSubmit={handleSaveQuestion} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={qForm.category} onChange={(e) => setQForm({ ...qForm, category: e.target.value as any })}>
              <option value="road_signs">Road Signs</option>
              <option value="traffic_rules">Traffic Rules</option>
              <option value="safety">Safety</option>
              <option value="right_of_way">Right of Way</option>
            </Select>
            <Input label="Sign Code (optional)" placeholder="STOP / GIVE_WAY / ZEBRA" value={qForm.signCode} onChange={(e) => setQForm({ ...qForm, signCode: e.target.value })} />
          </div>
          <Textarea label="Question Text *" value={qForm.questionText} onChange={(e) => setQForm({ ...qForm, questionText: e.target.value })} required />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Option 1 *" value={qForm.opt0} onChange={(e) => setQForm({ ...qForm, opt0: e.target.value })} required />
            <Input label="Option 2 *" value={qForm.opt1} onChange={(e) => setQForm({ ...qForm, opt1: e.target.value })} required />
            <Input label="Option 3" value={qForm.opt2} onChange={(e) => setQForm({ ...qForm, opt2: e.target.value })} />
            <Input label="Option 4" value={qForm.opt3} onChange={(e) => setQForm({ ...qForm, opt3: e.target.value })} />
          </div>
          <Select label="Correct Answer *" value={String(qForm.correctIndex)} onChange={(e) => setQForm({ ...qForm, correctIndex: Number(e.target.value) })}>
            <option value="0">Option 1</option>
            <option value="1">Option 2</option>
            <option value="2">Option 3</option>
            <option value="3">Option 4</option>
          </Select>
          <Textarea label="Explanation *" value={qForm.explanation} onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })} required />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={qForm.isActive} onChange={(e) => setQForm({ ...qForm, isActive: e.target.checked })} />
            Active in question bank
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setQModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={submitting}>Save Question</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
