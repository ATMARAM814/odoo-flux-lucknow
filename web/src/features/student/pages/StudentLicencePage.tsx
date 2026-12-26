import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  Car,
  CheckCircle2,
  Circle,
  Clock,
  FileCheck2,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDate } from '../../../shared/types';
import { Badge, Card, ErrorBanner, LoadingState, PageHeader } from '../../../shared/components/ui';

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

interface NextAction {
  title: string;
  message: string;
  actionLabel: string;
  actionTo: string;
  tone: string;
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
  eligibilityState: string;
  nextAction?: NextAction;
  llTestDate: string | null;
  rtoReference: string | null;
  practisedVehicleId: string | null;
  nextTestDate: string | null;
  permanentLicenceNumber: string | null;
  permanentIssueDate: string | null;
  attemptCount: number;
  attempts?: TestAttempt[];
}

const TIMELINE_STAGES = [
  { key: 'documents_pending', label: 'Documents Pending' },
  { key: 'documents_collected', label: 'Documents Collected' },
  { key: 'll_application', label: "LL Application" },
  { key: 'll_test_scheduled', label: 'LL Test Scheduled' },
  { key: 'll_issued', label: "Learner's Licence Issued" },
  { key: 'waiting_period', label: '30-Day Waiting Period' },
  { key: 'eligible_for_test', label: 'Eligible for Driving Test' },
  { key: 'driving_test_scheduled', label: 'RTO Test Scheduled' },
  { key: 'driving_test_result', label: 'Driving Test Result' },
  { key: 'permanent_licence_issued', label: 'Permanent Licence Issued' },
];

function getStageIndex(stage: string): number {
  if (stage === 'driving_test_passed' || stage === 'driving_test_failed') return 8;
  const idx = TIMELINE_STAGES.findIndex((s) => s.key === stage);
  return idx >= 0 ? idx : 0;
}

export function StudentLicencePage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';

  const [data, setData] = useState<LicenceCaseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    if (!learnerId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setNotFound(false);
    try {
      const res = await apiRequest<LicenceCaseDetail>(
        `/support/licences/${encodeURIComponent(learnerId)}`,
      );
      setData(res);
    } catch (e: any) {
      const msg = e instanceof Error ? e.message : 'Unable to load licence tracker';
      if (msg.includes('404') || msg.toLowerCase().includes('no licence case')) {
        setNotFound(true);
        setData(null);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [learnerId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading your Driving Licence Tracker..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="My Driving Licence"
          subtitle="Track your LL → 30-day waiting period → RTO driving test journey. FirstGear assists with processing and does not issue government licences."
        />
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {!error && (notFound || !data) && (
        <Card className="p-8 text-center">
          <FileCheck2 className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <h3 className="text-base font-semibold text-navy-900 dark:text-white">
            No Licence Application Started Yet
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Once your enrollment documents are verified, office staff will open your Learner&apos;s Licence tracking record here.
          </p>
          <div className="mt-4 flex justify-center gap-3">
            <Link
              to="/student/documents"
              className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              Upload Documents
            </Link>
            <Link
              to="/student/support"
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Contact Office
            </Link>
          </div>
        </Card>
      )}

      {data && (() => {
        const currentIdx = getStageIndex(data.stage);
        const attempts = data.attempts || [];
        const latestScheduled = attempts.find((a) => a.result === 'scheduled');
        const nextAction = data.nextAction;
        const toneClasses =
          nextAction?.tone === 'rose'
            ? 'border-rose-200 bg-rose-50 text-rose-900'
            : nextAction?.tone === 'amber'
            ? 'border-amber-200 bg-amber-50 text-amber-900'
            : nextAction?.tone === 'emerald'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : 'border-teal-200 bg-teal-50 text-teal-900';

        return (
          <>
            {/* Next Action Card */}
            {nextAction && (
              <div className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 ${toneClasses}`}>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide opacity-80">Next Action</p>
                  <h2 className="mt-0.5 text-base font-bold">{nextAction.title}</h2>
                  <p className="mt-0.5 text-sm opacity-90">{nextAction.message}</p>
                </div>
                <Link
                  to={nextAction.actionTo}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                >
                  {nextAction.actionLabel} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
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
                      data.eligibilityState === 'eligible'
                        ? 'emerald'
                        : data.eligibilityState === 'expired'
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
                  Docs: <strong className="capitalize">{data.documentStatus}</strong>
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
                    : 'Issued after LL'}
                </p>
              </Card>

              <Card className="p-4">
                <p className="text-xs text-slate-500">Effective Expiry (6 Months)</p>
                <p className="mt-1 text-base font-bold text-navy-900 dark:text-white tabular-nums">
                  {formatDate(data.effectiveExpiryDate)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {data.daysRemainingExpiry !== null
                    ? data.daysRemainingExpiry < 0
                      ? `Expired ${Math.abs(data.daysRemainingExpiry)} day(s) ago`
                      : `${data.daysRemainingExpiry} day(s) remaining`
                    : '—'}
                </p>
              </Card>
            </div>

            {/* Visual 10-Stage Journey Timeline */}
            <Card className="p-5">
              <h2 className="mb-4 text-base font-semibold text-navy-900 dark:text-white">
                Licence Journey Timeline
              </h2>
              {data.isExistingLlHolder && (
                <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-navy-800/50 dark:text-slate-300">
                  You already held a Learner&apos;s Licence before enrollment — earlier LL application steps are skipped automatically.
                </p>
              )}
              <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {TIMELINE_STAGES.map((step, idx) => {
                  const isSkipped = data.isExistingLlHolder && idx < 4;
                  const isDone = !isSkipped && idx < currentIdx;
                  const isCurrent = idx === currentIdx;
                  const label =
                    step.key === 'driving_test_result' && data.stage === 'driving_test_failed'
                      ? 'Driving Test Failed'
                      : step.key === 'driving_test_result' && data.stage === 'driving_test_passed'
                      ? 'Driving Test Passed'
                      : step.label;
                  return (
                    <li
                      key={step.key}
                      className={`rounded-lg border p-3 text-xs ${
                        isCurrent
                          ? 'border-teal-500 bg-teal-50 text-teal-900 dark:bg-teal-950/30 dark:text-teal-200'
                          : isDone
                          ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900 dark:bg-emerald-950/20'
                          : 'border-slate-200 bg-white text-slate-500 dark:border-navy-800 dark:bg-navy-900'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        {isDone ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        ) : isCurrent ? (
                          <Clock className="h-4 w-4 text-teal-600" />
                        ) : (
                          <Circle className="h-3.5 w-3.5 text-slate-300" />
                        )}
                        <span>{isSkipped ? 'Skipped' : isDone ? 'Completed' : isCurrent ? 'Current' : 'Pending'}</span>
                      </div>
                      <p className="mt-1 font-medium text-navy-900 dark:text-white">{label}</p>
                    </li>
                  );
                })}
              </ol>
            </Card>

            {/* RTO Appointment & Practised Vehicle */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="p-5">
                <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-navy-900 dark:text-white">
                  <Calendar className="h-4 w-4 text-teal-600" /> RTO Test Appointment
                </h2>
                {latestScheduled ? (
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Test Date</span>
                      <strong>{formatDate(latestScheduled.testDate)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Test Time</span>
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
                      <span className="text-slate-500">Vehicle Reservation</span>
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
                      Practised Vehicle: <strong>{data.practisedVehicleId || 'Assigned after lessons'}</strong>. Contact the office once eligible to book your RTO test.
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
                        {a.examinerNotes && <p className="mt-1 text-slate-600 dark:text-slate-300">{a.examinerNotes}</p>}
                        {a.result === 'failed' && (
                          <div className="mt-2 flex items-center justify-between rounded bg-amber-50 px-2.5 py-1.5 text-amber-800">
                            <span>Recommended: {a.recommendedExtraLessons || 3} extra practice lesson(s)</span>
                            <Link to="/student/book" className="font-semibold underline">
                              Book Lesson
                            </Link>
                          </div>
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
