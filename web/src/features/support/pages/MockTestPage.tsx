import { useEffect, useState } from 'react';
import { BookOpen, CalendarClock, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDate, formatDateTime } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, LoadingState, PageHeader, StatCard } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface ScheduledTest {
  id: string;
  learnerId: string;
  testType: 'theory' | 'mcq' | 'road_signs';
  testTypeLabel: string;
  scheduledDate: string;
  status: string;
  scorePercent: number | null;
  notes: string | null;
}

interface Question {
  id: string;
  category: string;
  questionText: string;
  signCode: string | null;
  options: string[];
}

interface SubmitResult {
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  scorePercent: number;
  passedThreshold: boolean;
  thresholdUsed: number;
  weakCategories: string[];
  disclaimer: string;
  corrections: Array<{
    questionId: string;
    questionText: string;
    chosenIndex: number | null;
    correctIndex: number;
    isCorrect: boolean;
    explanation: string;
    options: string[];
  }>;
}

interface AttemptHistory {
  totalAttempts: number;
  latestScorePercent: number;
  bestScorePercent: number;
  thresholdPercent: number;
  attempts: Array<{ id: string; scorePercent: number; correctCount: number; totalQuestions: number; passedThreshold: boolean; createdAt: string }>;
}

function RoadSign({ code }: { code: string | null }) {
  if (!code) return null;
  if (code === 'STOP') {
    return (
      <svg viewBox="0 0 80 80" className="h-16 w-16 shrink-0" aria-label="STOP sign">
        <polygon points="24,4 56,4 76,24 76,56 56,76 24,76 4,56 4,24" fill="#dc2626" stroke="#fff" strokeWidth="3" />
        <text x="40" y="45" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="bold">STOP</text>
      </svg>
    );
  }
  if (code === 'GIVE_WAY') {
    return (
      <svg viewBox="0 0 80 80" className="h-16 w-16 shrink-0" aria-label="Give Way sign">
        <polygon points="8,12 72,12 40,70" fill="#fff" stroke="#dc2626" strokeWidth="7" strokeLinejoin="round" />
      </svg>
    );
  }
  if (code === 'NO_PARKING') {
    return (
      <svg viewBox="0 0 80 80" className="h-16 w-16 shrink-0" aria-label="No Parking sign">
        <circle cx="40" cy="40" r="32" fill="#2563eb" stroke="#dc2626" strokeWidth="8" />
        <text x="40" y="50" textAnchor="middle" fill="#fff" fontSize="30" fontWeight="bold">P</text>
        <line x1="18" y1="18" x2="62" y2="62" stroke="#dc2626" strokeWidth="7" />
      </svg>
    );
  }
  if (code === 'STRAIGHT_ONLY') {
    return (
      <svg viewBox="0 0 80 80" className="h-16 w-16 shrink-0" aria-label="Compulsory ahead sign">
        <circle cx="40" cy="40" r="32" fill="#2563eb" stroke="#fff" strokeWidth="3" />
        <path d="M40 60 L40 22 M28 34 L40 20 L52 34" stroke="#fff" strokeWidth="7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (code === 'ZEBRA') {
    return (
      <svg viewBox="0 0 80 80" className="h-16 w-16 shrink-0" aria-label="Pedestrian crossing sign">
        <polygon points="40,8 74,70 6,70" fill="#fff" stroke="#dc2626" strokeWidth="6" strokeLinejoin="round" />
        <rect x="24" y="54" width="6" height="8" fill="#111" />
        <rect x="37" y="54" width="6" height="8" fill="#111" />
        <rect x="50" y="54" width="6" height="8" fill="#111" />
        <circle cx="40" cy="34" r="4" fill="#111" />
        <line x1="40" y1="38" x2="40" y2="50" stroke="#111" strokeWidth="3" />
      </svg>
    );
  }
  return null;
}

export function MockTestPage() {
  const { user } = useAuth();
  const toast = useToast();
  const learnerId = user?.learnerId || (user?.linkedLearnerIds?.[0] ?? 'L01');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [history, setHistory] = useState<AttemptHistory | null>(null);
  const [scheduled, setScheduled] = useState<ScheduledTest[]>([]);
  const [activeScheduled, setActiveScheduled] = useState<ScheduledTest | null>(null);
  const [selectedTestType, setSelectedTestType] = useState<'mcq' | 'theory' | 'road_signs'>('mcq');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async (testTypeOverride?: 'mcq' | 'theory' | 'road_signs') => {
    setLoading(true);
    setError('');
    const tType = testTypeOverride || selectedTestType;
    try {
      const [qsRes, histRes, schedRes] = await Promise.allSettled([
        apiRequest<Question[]>(`/support/mock-tests/questions?testType=${tType}`),
        apiRequest<AttemptHistory>(`/support/mock-tests/attempts/${learnerId}`),
        apiRequest<ScheduledTest[]>(`/support/mock-tests/scheduled?learnerId=${learnerId}`),
      ]);
      if (qsRes.status === 'fulfilled') setQuestions(qsRes.value);
      else setError(qsRes.reason instanceof Error ? qsRes.reason.message : 'Failed to load mock test questions');
      if (histRes.status === 'fulfilled') setHistory(histRes.value);
      if (schedRes.status === 'fulfilled') setScheduled(schedRes.value);
      else setScheduled([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load mock test');
    } finally {
      setLoading(false);
    }
  };

  const startScheduledTest = async (t: ScheduledTest) => {
    setActiveScheduled(t);
    setSelectedTestType(t.testType);
    setResult(null);
    setAnswers({});
    await load(t.testType);
  };

  useEffect(() => {
    load();
  }, [learnerId]);

  const handleSubmit = async () => {
    if (Object.keys(answers).length < questions.length) {
      toast.push('Please answer all questions before submitting.', 'info');
      return;
    }
    try {
      const res = await apiRequest<SubmitResult>('/support/mock-tests/submit', {
        method: 'POST',
        body: JSON.stringify({
          learnerId,
          answers,
          scheduledTestId: activeScheduled?.id || null,
          testType: activeScheduled?.testType || selectedTestType,
        }),
      });
      setResult(res);
      setActiveScheduled(null);
      toast.push(`Score: ${res.scorePercent}% (${res.correctCount}/${res.totalQuestions})`, res.passedThreshold ? 'success' : 'info');
      load(selectedTestType);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Submission failed', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Online Practice Mock Tests"
        subtitle={`Road signs & traffic rules practice for ${learnerId}. Practice tool only — not the official government exam.`}
      />

      {history && (
        <div className="grid grid-cols-3 gap-3 mb-6">
          <StatCard label="Latest Score" value={`${history.latestScorePercent}%`} tone="teal" icon={<BookOpen className="h-5 w-5" />} />
          <StatCard label="Best Score" value={`${history.bestScorePercent}%`} tone="emerald" />
          <StatCard label="Total Attempts" value={history.totalAttempts} sub={`Pass rule: ${history.thresholdPercent}%`} tone="navy" />
        </div>
      )}

      {scheduled.some((s) => s.status === 'scheduled') && (
        <Card className="p-4 mb-5 border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4" /> Scheduled Tests Assigned to You
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {scheduled.filter((s) => s.status === 'scheduled').map((s) => (
              <div
                key={s.id}
                className={`flex items-center justify-between gap-3 rounded-lg border bg-white dark:bg-navy-900 p-3 ${
                  activeScheduled?.id === s.id ? 'border-teal-600 ring-1 ring-teal-500' : 'border-slate-200 dark:border-navy-700'
                }`}
              >
                <div className="text-xs">
                  <p className="font-semibold text-navy-900 dark:text-white">{s.testTypeLabel}</p>
                  <p className="text-slate-500 tabular-nums">Due: {formatDate(s.scheduledDate)}</p>
                  {s.notes && <p className="text-slate-500 mt-0.5">{s.notes}</p>}
                </div>
                <Button size="sm" onClick={() => startScheduledTest(s)}>
                  {activeScheduled?.id === s.id ? 'Loaded' : 'Start Test'}
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={() => load()} /></div>}
      {loading ? (
        <LoadingState />
      ) : result ? (
        <div className="space-y-4">
          <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-navy-900 dark:text-white">
                Result: {result.scorePercent}% ({result.correctCount}/{result.totalQuestions})
              </h2>
              <p className="text-xs text-slate-500 mt-1">{result.disclaimer}</p>
              {result.weakCategories.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="text-xs text-slate-500">Weak topics:</span>
                  {result.weakCategories.map((c) => <Badge key={c} tone="amber">{c.replace('_', ' ')}</Badge>)}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={result.passedThreshold ? 'emerald' : 'rose'}>
                {result.passedThreshold ? 'Ready for Theory Test' : 'Needs More Preparation'}
              </Badge>
              <Button variant="outline" onClick={() => { setResult(null); setAnswers({}); }}>
                <RotateCcw className="h-4 w-4" /> Retake Test
              </Button>
            </div>
          </Card>

          <div className="space-y-3">
            {result.corrections.map((c, idx) => (
              <Card key={c.questionId} className="p-4">
                <div className="flex items-start gap-2">
                  {c.isCorrect ? <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" /> : <XCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />}
                  <div className="text-sm">
                    <p className="font-semibold text-navy-900 dark:text-white">{idx + 1}. {c.questionText}</p>
                    <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">Correct answer: <b>{c.options[c.correctIndex]}</b></p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{c.explanation}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {questions.map((q, idx) => (
            <Card key={q.id} className="p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <RoadSign code={q.signCode} />
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <Badge tone="navy">{q.category.replace('_', ' ')}</Badge>
                    <span className="text-xs text-slate-400">{idx + 1} / {questions.length}</span>
                  </div>
                  <p className="font-semibold text-navy-900 dark:text-white mb-3">{q.questionText}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt, oi) => (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                        className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                          answers[q.id] === oi
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 font-medium text-teal-900 dark:text-teal-200'
                            : 'border-slate-200 dark:border-navy-700 hover:bg-slate-50 dark:hover:bg-navy-800'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </Card>
          ))}

          {user?.role !== 'parent' && (
            <div className="flex justify-end">
              <Button size="lg" onClick={handleSubmit}>
                Submit Practice Test ({Object.keys(answers).length}/{questions.length})
              </Button>
            </div>
          )}
        </div>
      )}

      {history && history.attempts.length > 0 && !result && (
        <Card className="mt-6 p-4">
          <h3 className="text-sm font-semibold mb-2">Recent Attempts</h3>
          <div className="space-y-1.5 text-xs">
            {history.attempts.map((a) => (
              <div key={a.id} className="flex items-center justify-between border-b last:border-0 border-slate-100 dark:border-navy-800 py-1.5">
                <span className="tabular-nums">{formatDateTime(a.createdAt)}</span>
                <span className="font-semibold tabular-nums">{a.correctCount}/{a.totalQuestions} ({a.scorePercent}%)</span>
                <Badge tone={a.passedThreshold ? 'emerald' : 'amber'}>{a.passedThreshold ? 'Ready' : 'Retry'}</Badge>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
