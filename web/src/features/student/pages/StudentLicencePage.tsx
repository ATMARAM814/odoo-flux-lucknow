import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  Circle,
  Clock,
  FileCheck2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDate, formatPaise } from '../../../shared/types';
import { Badge, Card, ErrorBanner, LoadingState, PageHeader } from '../../../shared/components/ui';

const POLL_INTERVAL_MS = 15_000;

interface TestAttempt {
  id: string;
  attemptNo: number;
  testDate: string;
  testTime: string;
  rtoReference: string | null;
  practisedVehicleId: string | null;
  reservedVehicleId: string | null;
  vehicleReservationStatus: string | null;
  result: string;
  recommendedExtraLessons: number;
  recommendedNextCourse: string | null;
  examinerNotes: string | null;
}

interface LicenceCaseDetail {
  id: string;
  learnerId: string;
  learnerName: string;
  documentStatus: string;
  pendingBalancePaise: number;
  stage: string;
  isExistingLlHolder: boolean;
  llNumber: string | null;
  llIssueDate: string | null;
  earliestTestDate: string | null;
  effectiveExpiryDate: string | null;
  daysRemainingWaiting: number | null;
  daysRemainingExpiry: number | null;
  isExpired?: boolean;
  eligibilityState: string;
  llTestDate: string | null;
  rtoReference: string | null;
  practisedVehicleId: string | null;
  nextTestDate: string | null;
  permanentLicenceNumber: string | null;
  permanentIssueDate: string | null;
  attemptCount: number;
  attempts?: TestAttempt[];
}

interface LiveBalance {
  duePaise: number;
  paidPaise: number;
  totalPaise: number;
  hasPendingDues: boolean;
}

type StepStatus = 'pending' | 'current' | 'completed' | 'skipped' | 'failed' | 'expired';

interface TimelineStep {
  key: string;
  label: string;
  status: StepStatus;
  eventDate?: string | null;
  detail?: string;
}

function buildTimeline(data: LicenceCaseDetail): TimelineStep[] {
  const docStatus = (data.documentStatus || 'missing').toLowerCase();
  const docsVerified = docStatus === 'verified';
  const docsCollected = docsVerified || docStatus === 'received';
  const hasLl = Boolean(data.llNumber || data.llIssueDate);
  const attempts = data.attempts || [];
  const latestAttempt = attempts.length > 0 ? attempts[attempts.length - 1] : null;
  const hasScheduled = attempts.some((a) => a.result === 'scheduled');
  const hasPassed = attempts.some((a) => a.result === 'passed') || data.stage === 'driving_test_passed';
  const hasFailedOnly = !hasPassed && (attempts.some((a) => a.result === 'failed') || data.stage === 'driving_test_failed');
  const permanentIssued = data.stage === 'permanent_licence_issued' || Boolean(data.permanentIssueDate);
  const llExpired = !permanentIssued && (data.eligibilityState === 'expired' || Boolean(data.isExpired));
  const waitingDone = Boolean(
    data.daysRemainingWaiting !== null && data.daysRemainingWaiting === 0 && !llExpired,
  );

  // 1. Documents Pending
  const step1: TimelineStep = {
    key: 'documents_pending',
    label: 'Documents Pending',
    status: docsCollected ? 'completed' : 'current',
    detail: docsCollected ? 'Submitted' : `Status: ${docStatus}`,
  };

  // 2. Documents Collected / Verified (NEVER skipped even for existing LL holders)
  const step2: TimelineStep = {
    key: 'documents_collected',
    label: 'Documents Collected',
    status: docsVerified ? 'completed' : docsCollected ? 'current' : 'pending',
    detail: docsVerified ? 'Verified' : docsCollected ? 'Awaiting verification' : undefined,
  };

  // 3. Learner's Licence Application (skipped ONLY for existing LL holders)
  const step3: TimelineStep = {
    key: 'll_application',
    label: "Learner's Licence Application",
    status: data.isExistingLlHolder
      ? 'skipped'
      : hasLl || ['ll_test_scheduled', 'll_issued', 'waiting_period', 'eligible_for_test', 'driving_test_scheduled', 'driving_test_passed', 'driving_test_failed', 'permanent_licence_issued'].includes(data.stage)
      ? 'completed'
      : data.stage === 'll_application'
      ? 'current'
      : 'pending',
    detail: data.isExistingLlHolder ? 'Existing LL holder' : undefined,
  };

  // 4. LL Test Scheduled (skipped ONLY for existing LL holders)
  const step4: TimelineStep = {
    key: 'll_test_scheduled',
    label: "LL Test Scheduled",
    status: data.isExistingLlHolder
      ? 'skipped'
      : hasLl
      ? 'completed'
      : data.stage === 'll_test_scheduled'
      ? 'current'
      : 'pending',
    eventDate: data.isExistingLlHolder ? null : data.llTestDate,
    detail: data.isExistingLlHolder ? 'Existing LL holder' : undefined,
  };

  // 5. Learner's Licence Issued
  const step5: TimelineStep = {
    key: 'll_issued',
    label: "Learner's Licence Issued",
    status: hasLl
      ? llExpired
        ? 'expired'
        : 'completed'
      : data.stage === 'll_issued'
      ? 'current'
      : 'pending',
    eventDate: data.llIssueDate,
    detail: llExpired ? 'LL expired' : data.llNumber || undefined,
  };

  // 6. 30-Day Waiting Period
  const step6: TimelineStep = {
    key: 'waiting_period',
    label: '30-Day Waiting Period',
    status: !hasLl
      ? 'pending'
      : permanentIssued || waitingDone
      ? 'completed'
      : llExpired
      ? 'expired'
      : 'current',
    eventDate: data.earliestTestDate,
    detail: !hasLl
      ? undefined
      : permanentIssued || waitingDone
      ? 'Completed'
      : llExpired
      ? 'LL expired'
      : data.daysRemainingWaiting !== null
      ? `${data.daysRemainingWaiting} day(s) left`
      : undefined,
  };

  // 7. Eligible for Driving Test
  const step7: TimelineStep = {
    key: 'eligible_for_test',
    label: 'Eligible for Driving Test',
    status: permanentIssued || hasScheduled || hasPassed || hasFailedOnly
      ? 'completed'
      : llExpired
      ? 'expired'
      : waitingDone
      ? 'current'
      : 'pending',
    detail: llExpired
      ? 'LL expired — renew'
      : waitingDone && !hasScheduled && !hasPassed
      ? 'Date-eligible'
      : undefined,
  };

  // 8. RTO Test Scheduled
  const step8: TimelineStep = {
    key: 'driving_test_scheduled',
    label: 'RTO Test Scheduled',
    status: hasPassed || permanentIssued
      ? 'completed'
      : hasScheduled
      ? 'current'
      : hasFailedOnly
      ? 'pending'
      : 'pending',
    eventDate: hasScheduled
      ? attempts.find((a) => a.result === 'scheduled')?.testDate || data.nextTestDate
      : latestAttempt?.testDate || data.nextTestDate,
    detail: hasScheduled ? 'Appointment scheduled' : hasFailedOnly ? 'Retest not scheduled' : undefined,
  };

  // 9. Driving Test Result
  const step9: TimelineStep = {
    key: 'driving_test_result',
    label: hasPassed ? 'Driving Test Passed' : hasFailedOnly ? 'Driving Test Failed' : 'Driving Test Result',
    status: hasPassed
      ? 'completed'
      : hasFailedOnly
      ? 'failed'
      : 'pending',
    eventDate: hasPassed
      ? attempts.find((a) => a.result === 'passed')?.testDate
      : hasFailedOnly
      ? latestAttempt?.testDate
      : null,
  };

  // 10. Permanent Licence Issued (ONLY completed when actually recorded by staff)
  const step10: TimelineStep = {
    key: 'permanent_licence_issued',
    label: 'Permanent Licence Issued',
    status: permanentIssued ? 'completed' : 'pending',
    eventDate: data.permanentIssueDate,
    detail: data.permanentLicenceNumber || (hasPassed && !permanentIssued ? 'Awaiting issuance' : undefined),
  };

  return [step1, step2, step3, step4, step5, step6, step7, step8, step9, step10];
}

function stepBadgeStyles(status: StepStatus): string {
  switch (status) {
    case 'completed':
      return 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-200';
    case 'current':
      return 'border-teal-500 bg-teal-50 text-teal-900 dark:bg-teal-950/30 dark:text-teal-200';
    case 'failed':
      return 'border-rose-300 bg-rose-50 text-rose-900 dark:bg-rose-950/25 dark:text-rose-200';
    case 'expired':
      return 'border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/25 dark:text-amber-200';
    case 'skipped':
      return 'border-slate-200 bg-slate-50 text-slate-400 dark:border-navy-800 dark:bg-navy-900/50';
    default:
      return 'border-slate-200 bg-white text-slate-500 dark:border-navy-800 dark:bg-navy-900';
  }
}

export function StudentLicencePage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';

  const [data, setData] = useState<LicenceCaseDetail | null>(null);
  const [liveBalance, setLiveBalance] = useState<LiveBalance | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [staleError, setStaleError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const inFlightRef = useRef(false);

  const load = useCallback(async (isBackground = false) => {
    if (!learnerId || inFlightRef.current) return;
    inFlightRef.current = true;
    if (isBackground) {
      setRefreshing(true);
    } else if (!data) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    try {
      const [licRes, balRes] = await Promise.allSettled([
        apiRequest<LicenceCaseDetail>(`/support/licences/${encodeURIComponent(learnerId)}`),
        apiRequest<LiveBalance>(`/office/balance?learnerId=${encodeURIComponent(learnerId)}`),
      ]);

      if (balRes.status === 'fulfilled') {
        setLiveBalance(balRes.value);
      }

      if (licRes.status === 'fulfilled') {
        setData(licRes.value);
        setNotFound(false);
        setError('');
        setStaleError('');
        setLastUpdated(
          new Date().toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        );
      } else {
        const msg = licRes.reason instanceof Error ? licRes.reason.message : 'Unable to load licence tracker';
        if (msg.includes('404') || msg.toLowerCase().includes('no licence case')) {
          setNotFound(true);
          setData(null);
          setError('');
          setStaleError('');
        } else if (data) {
          // Preserve last-known valid data on temporary refresh failure
          setStaleError(`Unable to refresh latest data: ${msg}`);
        } else {
          setError(msg);
        }
      }
    } finally {
      inFlightRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [learnerId, data]);

  // Initial load
  useEffect(() => {
    load(false);
  }, [learnerId]);

  // Controlled background polling every 15s (only while tab is visible) + refresh on tab focus
  useEffect(() => {
    if (!learnerId) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        load(true);
      }
    }, POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        load(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [learnerId, load]);

  if (loading) return <LoadingState label="Loading your Driving Licence Tracker..." />;

  // Use authoritative live Office balance when available
  const pendingDuePaise = liveBalance ? liveBalance.duePaise : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="My Driving Licence"
          subtitle="Read-only licence journey tracker (Asia/Kolkata). FirstGear assists with processing and does not issue government licences."
        />
        <div className="flex items-center gap-3">
          {lastUpdated && (
            <span className="text-[11px] text-slate-500">
              {staleError ? 'Stale · ' : ''}Updated {lastUpdated} IST
            </span>
          )}
          <button
            onClick={() => load(false)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => load(false)} />}

      {staleError && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{staleError} (Showing last loaded information.)</span>
        </div>
      )}

      {!error && (notFound || !data) && (
        <Card className="p-8 text-center">
          <FileCheck2 className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <h3 className="text-base font-semibold text-navy-900 dark:text-white">
            No Licence Record Available Yet
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Your driving licence tracking record has not been created by the office yet. Once created, your real-time licence timeline and test details will appear here automatically.
          </p>
        </Card>
      )}

      {data && (() => {
        const timeline = buildTimeline(data);
        const attempts = data.attempts || [];
        const latestScheduled = attempts.find((a) => a.result === 'scheduled');
        const isExpired = data.stage !== 'permanent_licence_issued' && (data.eligibilityState === 'expired' || Boolean(data.isExpired));

        return (
          <>
            {/* Expiry Warning */}
            {isExpired && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>
                  Your Learner&apos;s Licence expired on <strong>{formatDate(data.effectiveExpiryDate)}</strong>. It is not currently eligible for an RTO driving test until renewed by the office.
                </span>
              </div>
            )}

            {/* Live Pending School Fee Warning (strictly separate from government RTO eligibility) */}
            {pendingDuePaise > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Pending driving school balance: <strong>{formatPaise(pendingDuePaise)}</strong>.{' '}
                  <span className="text-xs opacity-85">
                    (Driving school payment requirement — separate from government RTO date-based eligibility.)
                  </span>
                </span>
              </div>
            )}

            {/* Key Licence Details */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="p-4">
                <p className="text-xs text-slate-500">LL Number & Status</p>
                <p className="mt-1 text-base font-bold text-navy-900 dark:text-white tabular-nums">
                  {data.llNumber || 'Not issued'}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge
                    tone={
                      data.eligibilityState === 'eligible' || data.eligibilityState === 'permanent_issued'
                        ? 'emerald'
                        : isExpired
                        ? 'rose'
                        : 'amber'
                    }
                  >
                    {data.eligibilityState.replace(/_/g, ' ')}
                  </Badge>
                  {data.isExistingLlHolder && <Badge tone="navy">Existing LL</Badge>}
                </div>
              </Card>

              <Card className="p-4">
                <p className="text-xs text-slate-500">Issue Date</p>
                <p className="mt-1 text-base font-bold text-navy-900 dark:text-white tabular-nums">
                  {formatDate(data.llIssueDate)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Learner: <strong>{data.learnerId}</strong> · Docs:{' '}
                  <strong className="capitalize">{data.documentStatus}</strong>
                </p>
              </Card>

              <Card className="p-4">
                <p className="text-xs text-slate-500">Earliest Driving Test (+30d)</p>
                <p className="mt-1 text-base font-bold text-navy-900 dark:text-white tabular-nums">
                  {formatDate(data.earliestTestDate)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {data.daysRemainingWaiting !== null
                    ? data.daysRemainingWaiting > 0
                      ? `${data.daysRemainingWaiting} day(s) waiting left`
                      : 'Waiting period complete'
                    : 'Pending LL issuance'}
                </p>
              </Card>

              <Card className="p-4">
                <p className="text-xs text-slate-500">Effective Expiry (6 Months)</p>
                <p className="mt-1 text-base font-bold text-navy-900 dark:text-white tabular-nums">
                  {formatDate(data.effectiveExpiryDate)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {data.daysRemainingExpiry !== null
                    ? isExpired
                      ? '0 day(s) remaining (Expired)'
                      : `${data.daysRemainingExpiry} day(s) remaining`
                    : '—'}
                </p>
              </Card>
            </div>

            {/* 10-Stage Licence Journey Timeline */}
            <Card className="p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-navy-900 dark:text-white">
                  Licence Journey Timeline
                </h2>
                <span className="text-xs text-slate-500">
                  {data.learnerName} ({data.learnerId})
                </span>
              </div>
              {data.isExistingLlHolder && (
                <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-navy-800/50 dark:text-slate-300">
                  Existing Learner&apos;s Licence holder — school-managed LL application and LL test stages are skipped; document verification remains tracked by office staff.
                </p>
              )}
              <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {timeline.map((step) => (
                  <li key={step.key} className={`rounded-lg border p-3 text-xs ${stepBadgeStyles(step.status)}`}>
                    <div className="flex items-center gap-1.5 font-semibold capitalize">
                      {step.status === 'completed' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : step.status === 'current' ? (
                        <Clock className="h-4 w-4 text-teal-600" />
                      ) : step.status === 'failed' ? (
                        <XCircle className="h-4 w-4 text-rose-600" />
                      ) : step.status === 'expired' ? (
                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                      ) : (
                        <Circle className="h-3.5 w-3.5 text-slate-300" />
                      )}
                      <span>{step.status}</span>
                    </div>
                    <p className="mt-1 font-medium text-navy-900 dark:text-white">{step.label}</p>
                    {step.eventDate && (
                      <p className="mt-0.5 text-[11px] opacity-80 tabular-nums">{formatDate(step.eventDate)}</p>
                    )}
                    {step.detail && (
                      <p className="mt-0.5 text-[11px] opacity-75">{step.detail}</p>
                    )}
                  </li>
                ))}
              </ol>
            </Card>

            {/* RTO Appointment & Driving Test Attempt History */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="p-5">
                <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-navy-900 dark:text-white">
                  <Calendar className="h-4 w-4 text-teal-600" /> RTO Test Appointment
                </h2>
                {latestScheduled ? (
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Appointment Date</span>
                      <strong>{formatDate(latestScheduled.testDate)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Appointment Time</span>
                      <strong>{latestScheduled.testTime}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">RTO Reference</span>
                      <strong>{latestScheduled.rtoReference || data.rtoReference || 'Pending'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Reserved Vehicle</span>
                      <strong>{latestScheduled.reservedVehicleId || data.practisedVehicleId || 'TBD'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Appointment Status</span>
                      <Badge tone={latestScheduled.vehicleReservationStatus === 'confirmed' ? 'emerald' : 'amber'}>
                        {latestScheduled.vehicleReservationStatus || 'pending'}
                      </Badge>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">
                    <Car className="mx-auto mb-1.5 h-6 w-6 text-slate-300" />
                    <p className="font-medium text-slate-700 dark:text-slate-200">Not Scheduled</p>
                    <p className="mt-1 text-xs">
                      Practised Vehicle: <strong>{data.practisedVehicleId || 'Not assigned yet'}</strong>
                    </p>
                  </div>
                )}
              </Card>

              <Card className="p-5">
                <h2 className="mb-3 text-base font-semibold text-navy-900 dark:text-white">
                  Driving Test Attempt History ({data.attemptCount})
                </h2>
                {attempts.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">
                    No driving test attempts recorded yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {attempts.map((a) => (
                      <div key={a.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-navy-800">
                        <div className="flex items-center justify-between gap-2">
                          <strong>Attempt #{a.attemptNo} · {formatDate(a.testDate)} ({a.testTime})</strong>
                          <Badge tone={a.result === 'passed' ? 'emerald' : a.result === 'failed' ? 'rose' : 'navy'}>
                            {a.result}
                          </Badge>
                        </div>
                        {a.examinerNotes && (
                          <p className="mt-1 text-slate-600 dark:text-slate-300">{a.examinerNotes}</p>
                        )}
                        {a.result === 'failed' && (
                          <p className="mt-1 text-amber-800">
                            {latestScheduled
                              ? `Retest scheduled for ${formatDate(latestScheduled.testDate)}.`
                              : 'Retest not scheduled yet.'}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </>
        );
      })()}
    </div>
  );
}
