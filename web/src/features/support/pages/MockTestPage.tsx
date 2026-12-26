import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  Flag,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDate, formatDateTime } from '../../../shared/types';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  LoadingState,
  Modal,
  PageHeader,
  StatCard,
} from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface ScheduledTest {
  id: string;
  learnerId: string;
  testType: 'theory' | 'mcq' | 'road_signs';
  testTypeLabel: string;
  scheduledDate: string;
  status: 'scheduled' | 'started' | 'completed' | 'cancelled' | string;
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
  attempts: Array<{
    id: string;
    scorePercent: number;
    correctCount: number;
    totalQuestions: number;
    passedThreshold: boolean;
    createdAt: string;
  }>;
}

interface SavedExamState {
  answers: Record<string, number>;
  marked: string[];
  currentIdx: number;
  deadlineMs: number;
}

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function formatTimer(seconds: number) {
  const s = Math.max(0, seconds);
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function RoadSign({ code }: { code: string | null }) {
  if (!code) return null;
  if (code === 'STOP') {
    return (
      <div className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-800/50 p-3 shrink-0">
        <svg viewBox="0 0 80 80" className="h-24 w-24" aria-label="STOP sign">
          <polygon points="24,4 56,4 76,24 76,56 56,76 24,76 4,56 4,24" fill="#dc2626" stroke="#fff" strokeWidth="3" />
          <text x="40" y="45" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="bold">STOP</text>
        </svg>
        <span className="text-[10px] uppercase tracking-wider text-slate-400">Road Sign</span>
      </div>
    );
  }
  if (code === 'GIVE_WAY') {
    return (
      <div className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-800/50 p-3 shrink-0">
        <svg viewBox="0 0 80 80" className="h-24 w-24" aria-label="Give Way sign">
          <polygon points="8,12 72,12 40,70" fill="#fff" stroke="#dc2626" strokeWidth="7" strokeLinejoin="round" />
        </svg>
        <span className="text-[10px] uppercase tracking-wider text-slate-400">Road Sign</span>
      </div>
    );
  }
  if (code === 'NO_PARKING') {
    return (
      <div className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-800/50 p-3 shrink-0">
        <svg viewBox="0 0 80 80" className="h-24 w-24" aria-label="No Parking sign">
          <circle cx="40" cy="40" r="32" fill="#2563eb" stroke="#dc2626" strokeWidth="8" />
          <text x="40" y="50" textAnchor="middle" fill="#fff" fontSize="30" fontWeight="bold">P</text>
          <line x1="18" y1="18" x2="62" y2="62" stroke="#dc2626" strokeWidth="7" />
        </svg>
        <span className="text-[10px] uppercase tracking-wider text-slate-400">Road Sign</span>
      </div>
    );
  }
  if (code === 'STRAIGHT_ONLY') {
    return (
      <div className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-800/50 p-3 shrink-0">
        <svg viewBox="0 0 80 80" className="h-24 w-24" aria-label="Compulsory ahead sign">
          <circle cx="40" cy="40" r="32" fill="#2563eb" stroke="#fff" strokeWidth="3" />
          <path d="M40 60 L40 22 M28 34 L40 20 L52 34" stroke="#fff" strokeWidth="7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="text-[10px] uppercase tracking-wider text-slate-400">Road Sign</span>
      </div>
    );
  }
  if (code === 'ZEBRA') {
    return (
      <div className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-800/50 p-3 shrink-0">
        <svg viewBox="0 0 80 80" className="h-24 w-24" aria-label="Pedestrian crossing sign">
          <polygon points="40,8 74,70 6,70" fill="#fff" stroke="#dc2626" strokeWidth="6" strokeLinejoin="round" />
          <rect x="24" y="54" width="6" height="8" fill="#111" />
          <rect x="37" y="54" width="6" height="8" fill="#111" />
          <rect x="50" y="54" width="6" height="8" fill="#111" />
          <circle cx="40" cy="34" r="4" fill="#111" />
          <line x1="40" y1="38" x2="40" y2="50" stroke="#111" strokeWidth="3" />
        </svg>
        <span className="text-[10px] uppercase tracking-wider text-slate-400">Road Sign</span>
      </div>
    );
  }
  return null;
}

export function MockTestPage() {
  const { user } = useAuth();
  const toast = useToast();
  const learnerId = user?.learnerId || (user?.linkedLearnerIds?.[0] ?? '');
  const isStaffView = user?.role === 'admin' || user?.role === 'staff';

  const [history, setHistory] = useState<AttemptHistory | null>(null);
  const [scheduled, setScheduled] = useState<ScheduledTest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Active exam state
  const [activeExam, setActiveExam] = useState<ScheduledTest | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [marked, setMarked] = useState<string[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [deadlineMs, setDeadlineMs] = useState<number | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [startingExam, setStartingExam] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const autoSubmittedRef = useRef(false);

  const storageKey = (examId: string) => `fg_mock_state_${examId}`;

  const loadLobby = useCallback(async (silent = false) => {
    if (!learnerId) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError('');
    try {
      const [histRes, schedRes] = await Promise.allSettled([
        apiRequest<AttemptHistory>(`/support/mock-tests/attempts/${learnerId}`),
        apiRequest<ScheduledTest[]>(`/support/mock-tests/scheduled?learnerId=${learnerId}`),
      ]);
      if (histRes.status === 'fulfilled') setHistory(histRes.value);
      if (schedRes.status === 'fulfilled') setScheduled(schedRes.value);
      else setError(schedRes.reason instanceof Error ? schedRes.reason.message : 'Failed to load scheduled tests');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [learnerId]);

  useEffect(() => {
    loadLobby();
  }, [loadLobby]);

  // Auto-refresh lobby every 15s while student waits for office staff to unlock/start exam
  useEffect(() => {
    if (activeExam || result || isStaffView || !learnerId) return;
    const timer = setInterval(() => loadLobby(true), 15000);
    return () => clearInterval(timer);
  }, [activeExam, result, isStaffView, learnerId, loadLobby]);

  // Persist exam progress so refresh never wipes answers or timer
  useEffect(() => {
    if (!activeExam || !deadlineMs) return;
    const state: SavedExamState = { answers, marked, currentIdx, deadlineMs };
    try {
      localStorage.setItem(storageKey(activeExam.id), JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [activeExam, answers, marked, currentIdx, deadlineMs]);

  const submitExam = useCallback(
    async (isAuto = false) => {
      if (!activeExam || submitting) return;
      setSubmitting(true);
      setConfirmOpen(false);
      try {
        const res = await apiRequest<SubmitResult>('/support/mock-tests/submit', {
          method: 'POST',
          body: JSON.stringify({
            learnerId,
            answers,
            scheduledTestId: activeExam.id,
            testType: activeExam.testType,
          }),
        });
        try {
          localStorage.removeItem(storageKey(activeExam.id));
        } catch {
          // ignore
        }
        setResult(res);
        setActiveExam(null);
        setDeadlineMs(null);
        toast.push(
          isAuto
            ? `Time's up! Exam auto-submitted. Score: ${res.scorePercent}%`
            : `Exam submitted! Score: ${res.scorePercent}% (${res.correctCount}/${res.totalQuestions})`,
          res.passedThreshold ? 'success' : 'info'
        );
        loadLobby(true);
      } catch (e) {
        toast.push(e instanceof Error ? e.message : 'Submission failed', 'error');
      } finally {
        setSubmitting(false);
      }
    },
    [activeExam, answers, learnerId, loadLobby, submitting, toast]
  );

  // Countdown tick + auto-submit when timer hits 0
  useEffect(() => {
    if (!activeExam || !deadlineMs) return;
    const tick = () => {
      const left = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
      setRemainingSec(left);
      if (left === 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        submitExam(true);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeExam, deadlineMs, submitExam]);

  const beginExam = async (exam: ScheduledTest) => {
    setStartingExam(true);
    setError('');
    autoSubmittedRef.current = false;
    try {
      const qs = await apiRequest<Question[]>(
        `/support/mock-tests/questions?testType=${exam.testType}&scheduledTestId=${exam.id}`
      );
      if (!qs.length) {
        toast.push('No questions available in the question bank for this test.', 'error');
        return;
      }
      // Restore saved attempt if student refreshed mid-exam
      let restored: SavedExamState | null = null;
      try {
        const raw = localStorage.getItem(storageKey(exam.id));
        if (raw) restored = JSON.parse(raw);
      } catch {
        restored = null;
      }

      const defaultDurationMs = Math.max(10, qs.length) * 60 * 1000; // 1 min per question, min 10 min
      const nextDeadline =
        restored?.deadlineMs && restored.deadlineMs > Date.now()
          ? restored.deadlineMs
          : Date.now() + defaultDurationMs;

      setQuestions(qs);
      setAnswers(restored?.answers || {});
      setMarked(restored?.marked || []);
      setCurrentIdx(restored?.currentIdx && restored.currentIdx < qs.length ? restored.currentIdx : 0);
      setDeadlineMs(nextDeadline);
      setRemainingSec(Math.max(0, Math.floor((nextDeadline - Date.now()) / 1000)));
      setResult(null);
      setActiveExam(exam);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to start exam. It may still be locked by office staff.';
      setError(msg);
      toast.push(msg, 'error');
      loadLobby(true);
    } finally {
      setStartingExam(false);
    }
  };

  const toggleMark = (qId: string) => {
    setMarked((prev) => (prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId]));
  };

  const clearAnswer = (qId: string) => {
    setAnswers((prev) => {
      const next = { ...prev };
      delete next[qId];
      return next;
    });
  };

  const liveExams = scheduled.filter((s) => s.status === 'started');
  const waitingExams = scheduled.filter((s) => s.status === 'scheduled');
  const answeredCount = questions.filter((q) => answers[q.id] !== undefined).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);
  const currentQ = questions[currentIdx];

  // =========================================================================
  // VIEW 1: ACTIVE EXAMINATION INTERFACE
  // =========================================================================
  if (activeExam && currentQ) {
    const isMarked = marked.includes(currentQ.id);
    const chosen = answers[currentQ.id];
    const progressPct = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;
    const isLowTime = remainingSec <= 60;
    const isWarnTime = remainingSec > 60 && remainingSec <= 300;

    return (
      <div className="space-y-4">
        {/* Sticky Exam Header */}
        <Card className="sticky top-2 z-20 p-4 border-teal-200 dark:border-teal-800 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Badge tone="emerald">LIVE EXAM</Badge>
                <span className="text-xs font-medium text-slate-500">{learnerId}</span>
              </div>
              <h1 className="text-lg font-bold text-navy-900 dark:text-white mt-0.5">
                {activeExam.testTypeLabel}
              </h1>
            </div>

            <div className="flex items-center gap-3">
              <div
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-base font-bold tabular-nums ${
                  isLowTime
                    ? 'border-rose-400 bg-rose-50 text-rose-700 animate-pulse dark:bg-rose-950/50 dark:text-rose-300'
                    : isWarnTime
                      ? 'border-amber-400 bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-navy-900 dark:border-navy-700 dark:bg-navy-800 dark:text-white'
                }`}
              >
                <Clock className="h-4 w-4" />
                {formatTimer(remainingSec)}
              </div>
              <Button size="sm" onClick={() => setConfirmOpen(true)} disabled={submitting}>
                Submit Exam
              </Button>
            </div>
          </div>

          <div className="mt-3">
            <div className="flex justify-between text-xs text-slate-500 mb-1">
              <span>Progress: <b className="text-navy-900 dark:text-white">{answeredCount}</b> of {questions.length} answered</span>
              <span className="tabular-nums">{progressPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-navy-800 overflow-hidden">
              <div
                className="h-full bg-teal-600 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </Card>

        {/* Main 2-column Exam Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4 items-start">
          {/* Question Stage */}
          <Card className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-navy-800 pb-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 items-center rounded-md bg-navy-900 px-2.5 text-xs font-bold text-white dark:bg-teal-600">
                  Question {currentIdx + 1} / {questions.length}
                </span>
                <Badge tone="navy">{currentQ.category.replace('_', ' ')}</Badge>
              </div>
              {isMarked && (
                <Badge tone="amber">
                  <Flag className="h-3 w-3 mr-1" /> Marked for Review
                </Badge>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-start gap-5">
              <RoadSign code={currentQ.signCode} />
              <div className="flex-1 space-y-4">
                <p className="text-base sm:text-lg font-semibold leading-relaxed text-navy-900 dark:text-white">
                  {currentQ.questionText}
                </p>

                <div className="space-y-2.5">
                  {currentQ.options.map((opt, oi) => {
                    const selected = chosen === oi;
                    return (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [currentQ.id]: oi }))}
                        className={`w-full flex items-center gap-3.5 rounded-xl border-2 px-4 py-3 text-left text-sm transition ${
                          selected
                            ? 'border-teal-600 bg-teal-50/80 dark:bg-teal-950/40 text-teal-950 dark:text-teal-100 shadow-sm'
                            : 'border-slate-200 dark:border-navy-700 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-navy-800/70 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            selected
                              ? 'bg-teal-600 text-white'
                              : 'bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {LETTERS[oi] ?? oi + 1}
                        </span>
                        <span className="font-medium leading-snug">{opt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Bottom Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-100 dark:border-navy-800">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => toggleMark(currentQ.id)}
                >
                  <Flag className={`h-3.5 w-3.5 ${isMarked ? 'text-amber-500 fill-amber-500' : ''}`} />
                  {isMarked ? 'Unmark Review' : 'Mark for Review'}
                </Button>
                {chosen !== undefined && (
                  <Button variant="ghost" size="sm" onClick={() => clearAnswer(currentQ.id)}>
                    Clear Response
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Previous
                </Button>
                {currentIdx < questions.length - 1 ? (
                  <Button
                    size="sm"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                  >
                    Next <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => setConfirmOpen(true)}>
                    Finish & Submit
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {/* Question Navigation Palette */}
          <Card className="p-4 space-y-4 lg:sticky lg:top-32">
            <div>
              <h3 className="text-sm font-bold text-navy-900 dark:text-white">Question Palette</h3>
              <p className="text-xs text-slate-500 mt-0.5">Click any number to jump directly.</p>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const isAns = answers[q.id] !== undefined;
                const isRev = marked.includes(q.id);
                const isCur = idx === currentIdx;
                let cls = 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-navy-800 dark:text-slate-300 dark:border-navy-700';
                if (isRev) cls = 'bg-amber-100 text-amber-800 border-amber-400 dark:bg-amber-950/60 dark:text-amber-300';
                else if (isAns) cls = 'bg-emerald-100 text-emerald-800 border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-300';
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`h-9 rounded-lg border text-xs font-bold tabular-nums transition ${cls} ${
                      isCur ? 'ring-2 ring-teal-500 ring-offset-1 dark:ring-offset-navy-900' : ''
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5 text-xs border-t border-slate-100 dark:border-navy-800 pt-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-emerald-400 inline-block" /> Answered</span>
                <span className="font-bold tabular-nums">{answeredCount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-amber-400 inline-block" /> Marked for Review</span>
                <span className="font-bold tabular-nums">{marked.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-slate-300 dark:bg-navy-700 inline-block" /> Not Answered</span>
                <span className="font-bold tabular-nums">{unansweredCount}</span>
              </div>
            </div>

            <Button className="w-full" onClick={() => setConfirmOpen(true)} disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Examination'}
            </Button>
            <p className="text-[11px] text-center text-slate-400">
              Answers autosave automatically.
            </p>
          </Card>
        </div>

        {/* Submit Confirmation Modal */}
        <Modal
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          title="Submit Examination?"
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Once submitted, you cannot change your answers for this scheduled exam.
            </p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 p-3">
                <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">{answeredCount}</p>
                <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">Answered</p>
              </div>
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 p-3">
                <p className="text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums">{marked.length}</p>
                <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80">Marked</p>
              </div>
              <div className="rounded-lg bg-slate-100 dark:bg-navy-800 p-3">
                <p className="text-lg font-bold text-slate-700 dark:text-slate-200 tabular-nums">{unansweredCount}</p>
                <p className="text-[11px] text-slate-500">Unanswered</p>
              </div>
            </div>
            {unansweredCount > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>You still have {unansweredCount} unanswered question(s). Unanswered questions receive 0 marks.</span>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmOpen(false)}>Continue Exam</Button>
              <Button onClick={() => submitExam(false)} disabled={submitting}>
                {submitting ? 'Submitting...' : 'Confirm & Submit'}
              </Button>
            </div>
          </div>
        </Modal>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: RESULT & DETAILED REVIEW
  // =========================================================================
  if (result) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Examination Result"
          subtitle="Detailed score breakdown and question-by-question review."
        />

        <Card className={`p-6 border-2 ${result.passedThreshold ? 'border-emerald-300 dark:border-emerald-800' : 'border-rose-300 dark:border-rose-800'}`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <Badge tone={result.passedThreshold ? 'emerald' : 'rose'}>
                {result.passedThreshold ? 'PASSED · Ready for Theory Test' : 'FAILED · Needs More Preparation'}
              </Badge>
              <h2 className="text-3xl font-extrabold text-navy-900 dark:text-white tabular-nums mt-1">
                {result.scorePercent}%
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                You scored <b>{result.correctCount}</b> out of <b>{result.totalQuestions}</b> (Passing rule: {result.thresholdUsed}%).
              </p>
              <p className="text-xs text-slate-400">{result.disclaimer}</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setResult(null)}>
                <RotateCcw className="h-4 w-4" /> Back to Mock Tests
              </Button>
            </div>
          </div>

          {result.weakCategories.length > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-navy-800 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Focus areas to revise:</span>
              {result.weakCategories.map((c) => (
                <Badge key={c} tone="amber">{c.replace('_', ' ')}</Badge>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-3">
          <h3 className="text-sm font-bold text-navy-900 dark:text-white">Question Review</h3>
          {result.corrections.map((c, idx) => (
            <Card key={c.questionId} className="p-4 sm:p-5">
              <div className="flex items-start gap-3">
                {c.isCorrect ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 text-sm space-y-1.5">
                  <p className="font-semibold text-navy-900 dark:text-white">
                    {idx + 1}. {c.questionText}
                  </p>
                  <p className={`text-xs ${c.isCorrect ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                    Your answer:{' '}
                    <b>
                      {c.chosenIndex !== null && c.chosenIndex !== undefined && c.options[c.chosenIndex]
                        ? `${LETTERS[c.chosenIndex]}. ${c.options[c.chosenIndex]}`
                        : 'Not answered'}
                    </b>
                  </p>
                  {!c.isCorrect && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-300">
                      Correct answer: <b>{LETTERS[c.correctIndex]}. {c.options[c.correctIndex]}</b>
                    </p>
                  )}
                  <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-navy-800/60 rounded-lg p-2.5">
                    {c.explanation}
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: STUDENT EXAM LOBBY / LOCKED SCREEN
  // =========================================================================
  return (
    <div className="space-y-5">
      <PageHeader
        title="Mock Tests"
        subtitle={
          learnerId
            ? `Scheduled driving theory examinations for ${learnerId}. Exams remain locked until started by office staff.`
            : 'Mock tests are assigned and started by FirstGear office staff.'
        }
        actions={
          <Button variant="outline" size="sm" onClick={() => loadLobby()}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh Status
          </Button>
        }
      />

      {history && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <StatCard label="Latest Score" value={`${history.latestScorePercent}%`} tone="teal" icon={<BookOpen className="h-5 w-5" />} />
          <StatCard label="Best Score" value={`${history.bestScorePercent}%`} tone="emerald" icon={<ShieldCheck className="h-5 w-5" />} />
          <StatCard label="Total Attempts" value={history.totalAttempts} sub={`Pass mark: ${history.thresholdPercent}%`} tone="navy" />
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={() => loadLobby()} />}

      {loading ? (
        <LoadingState label="Checking exam status..." />
      ) : liveExams.length > 0 ? (
        <div className="space-y-4">
          {liveExams.map((exam) => (
            <Card key={exam.id} className="p-6 border-2 border-emerald-400 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/20">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="emerald">LIVE · UNLOCKED BY OFFICE STAFF</Badge>
                    <span className="text-xs font-mono text-slate-500">{exam.id}</span>
                  </div>
                  <h2 className="text-xl font-bold text-navy-900 dark:text-white">{exam.testTypeLabel}</h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Scheduled Date: <b>{formatDate(exam.scheduledDate)}</b>
                    {history ? ` · Passing Score: ${history.thresholdPercent}%` : ''}
                  </p>
                  {exam.notes && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-navy-900 rounded-lg border border-slate-200 dark:border-navy-700 p-2.5">
                      <b>Instructions:</b> {exam.notes}
                    </p>
                  )}
                  <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1 pt-1 list-disc list-inside">
                    <li>Questions appear one at a time with a navigation palette and countdown timer.</li>
                    <li>Your answers are autosaved — refreshing the page will resume your exam.</li>
                    <li>The exam auto-submits automatically when the timer reaches 00:00.</li>
                  </ul>
                </div>

                {user?.role !== 'parent' && (
                  <Button
                    size="lg"
                    onClick={() => beginExam(exam)}
                    disabled={startingExam}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                  >
                    <Play className="h-4 w-4" />
                    {startingExam ? 'Loading Exam...' : 'Start Examination'}
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="p-8 text-center border-dashed border-2 border-slate-300 dark:border-navy-700 bg-slate-50/70 dark:bg-navy-900/40">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-200/80 dark:bg-navy-800 text-slate-500 dark:text-slate-400 mb-4">
            <Lock className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-bold text-navy-900 dark:text-white">
            {waitingExams.length > 0 ? 'Your Mock Test is Locked' : 'Mock Test Section Locked'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto mt-1.5">
            {waitingExams.length > 0
              ? 'Your scheduled exam has not been started yet. Once office staff starts your exam, this screen will unlock automatically.'
              : 'You cannot start a mock test on your own. Please wait for FirstGear office staff to schedule and start your examination.'}
          </p>

          {waitingExams.length > 0 && (
            <div className="mt-5 max-w-lg mx-auto space-y-2 text-left">
              {waitingExams.map((exam) => (
                <div
                  key={exam.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900 p-3.5"
                >
                  <div className="flex items-center gap-3">
                    <CalendarClock className="h-5 w-5 text-amber-500 shrink-0" />
                    <div className="text-xs">
                      <p className="font-semibold text-navy-900 dark:text-white">{exam.testTypeLabel}</p>
                      <p className="text-slate-500 tabular-nums">Scheduled: {formatDate(exam.scheduledDate)}</p>
                      {exam.notes && <p className="text-slate-500 mt-0.5">{exam.notes}</p>}
                    </div>
                  </div>
                  <Badge tone="amber">
                    <Lock className="h-3 w-3 mr-1" /> Locked
                  </Badge>
                </div>
              ))}
            </div>
          )}

          <p className="text-[11px] text-slate-400 mt-5">
            Status refreshes automatically every 15 seconds.
          </p>
        </Card>
      )}

      {history && history.attempts.length > 0 && (
        <Card className="p-4 sm:p-5">
          <h3 className="text-sm font-bold text-navy-900 dark:text-white mb-3">Previous Exam Results</h3>
          <div className="divide-y divide-slate-100 dark:divide-navy-800 text-xs">
            {history.attempts.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <span className="font-mono text-slate-400 mr-2">{a.id}</span>
                  <span className="tabular-nums text-slate-600 dark:text-slate-300">{formatDateTime(a.createdAt)}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold tabular-nums text-navy-900 dark:text-white">
                    {a.correctCount}/{a.totalQuestions} ({a.scorePercent}%)
                  </span>
                  <Badge tone={a.passedThreshold ? 'emerald' : 'rose'}>
                    {a.passedThreshold ? 'Passed' : 'Failed'}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
