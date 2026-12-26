import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Car,
  CheckCircle2,
  Clock,
  CreditCard,
  FileCheck2,
  MapPin,
  Monitor,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatINR } from '../studentApi';
import type { Course, Enrollment, OfficeSettings } from '../../office/types';
import { Card, ErrorBanner, LoadingState, PageHeader } from '../../../shared/components/ui';

function computeInvoiceBreakdown(basePaise: number, gstRateBps: number, gstInclusive: boolean) {
  let subtotalPaise = basePaise;
  let gstPaise = 0;
  let totalPaise = basePaise;
  if (gstRateBps > 0) {
    if (gstInclusive) {
      gstPaise = Math.round((basePaise * gstRateBps) / (10000 + gstRateBps));
      subtotalPaise = basePaise - gstPaise;
      totalPaise = basePaise;
    } else {
      gstPaise = Math.round((basePaise * gstRateBps) / 10000);
      totalPaise = basePaise + gstPaise;
    }
  }
  const inst1Paise = Math.floor(totalPaise / 2);
  const inst2Paise = totalPaise - inst1Paise; // exact integer-paise balance
  return { subtotalPaise, gstPaise, totalPaise, inst1Paise, inst2Paise };
}

export function StudentExploreCoursesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const learnerId = user?.learnerId || '';

  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [settings, setSettings] = useState<OfficeSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selected, setSelected] = useState<Course | null>(null);
  const [paymentPlan, setPaymentPlan] = useState<'full' | 'half_split'>('full');
  const [dlConfirmed, setDlConfirmed] = useState(false);
  const [purchasing, setPurchasing] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, eRes, sRes] = await Promise.allSettled([
        apiRequest<Course[]>('/office/courses'),
        learnerId
          ? apiRequest<Enrollment[]>(`/office/enrollments?learnerId=${encodeURIComponent(learnerId)}`)
          : Promise.resolve([] as Enrollment[]),
        apiRequest<OfficeSettings>('/office/settings'),
      ]);
      if (cRes.status === 'fulfilled') {
        setCourses(cRes.value.filter((c) => c.isActive));
      } else {
        setError(cRes.reason?.message || 'Unable to load courses.');
      }
      if (eRes.status === 'fulfilled') {
        setEnrollments(eRes.value);
      }
      if (sRes.status === 'fulfilled') {
        setSettings(sRes.value);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [learnerId]);

  const activeEnrollmentCodes = new Set(
    enrollments.filter((e) => e.status === 'active').map((e) => e.courseCode),
  );

  const handleConfirmPurchase = async () => {
    if (!selected || !learnerId || purchasing) return;
    if (selected.requiresExistingLicence && !dlConfirmed) {
      setError('Please confirm that you hold a valid existing driving licence to purchase the Refresher course.');
      return;
    }
    setPurchasing(true);
    setError('');
    setNotice('');
    try {
      const enr = await apiRequest<Enrollment>('/office/enrollments', {
        method: 'POST',
        body: JSON.stringify({
          learnerId,
          courseCode: selected.code,
          paymentPlan,
          existingLicenceConfirmed: dlConfirmed,
          createInvoice: true,
        }),
      });
      setSelected(null);
      setDlConfirmed(false);
      setNotice(`Enrolled in ${enr.courseName} (${enr.id})! Redirecting to payment...`);
      navigate(`/student/payments?enrollmentId=${encodeURIComponent(enr.id)}&plan=${encodeURIComponent(paymentPlan)}`);
    } catch (err: any) {
      setError(err?.message || 'Could not create enrollment. Please try again.');
    } finally {
      setPurchasing(false);
    }
  };

  if (loading) return <LoadingState label="Loading available courses..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Explore Courses"
        subtitle="Browse active FirstGear driving courses, compare inclusions, and enroll online."
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {courses.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-500">
          No active courses are available right now. Please check back later.
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {courses.map((course) => {
            const alreadyEnrolled = activeEnrollmentCodes.has(course.code);
            return (
              <Card key={course.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-block rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-700">
                        {course.vehicleType === 'scooter' ? 'Two-Wheeler' : 'Four-Wheeler'}
                      </span>
                      <h2 className="mt-1.5 text-lg font-bold text-navy-900 dark:text-white">
                        {course.name}
                      </h2>
                    </div>
                    <div className="text-right">
                      <p className="text-xl font-bold text-navy-900 dark:text-white tabular-nums">
                        {formatINR(course.pricePaise)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {course.isPayPerLesson ? 'per lesson' : 'course package'}
                      </p>
                    </div>
                  </div>

                  {course.description && (
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                      {course.description}
                    </p>
                  )}

                  <ul className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <li className="flex items-center gap-1.5">
                      <Car className="h-3.5 w-3.5 text-teal-600" />
                      {course.includedLessons > 0
                        ? `${course.includedLessons} practical lessons`
                        : 'Pay per lesson'}
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-teal-600" />
                      {course.durationMin} min per lesson
                    </li>
                    {course.simulatorCount > 0 && (
                      <li className="flex items-center gap-1.5">
                        <Monitor className="h-3.5 w-3.5 text-teal-600" />
                        {course.simulatorCount} simulator sessions
                      </li>
                    )}
                    {course.includesTheory && (
                      <li className="flex items-center gap-1.5">
                        <BookOpen className="h-3.5 w-3.5 text-teal-600" />
                        Theory &amp; road signs
                      </li>
                    )}
                    {course.includesHomePickup && (
                      <li className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-teal-600" />
                        Home pickup included
                      </li>
                    )}
                    {course.includesLicenceAssistance && (
                      <li className="flex items-center gap-1.5">
                        <FileCheck2 className="h-3.5 w-3.5 text-teal-600" />
                        Licence &amp; RTO assistance
                      </li>
                    )}
                  </ul>

                  {course.requiresExistingLicence && (
                    <p className="mt-3 rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-800">
                      Eligibility: Existing valid driving licence required.
                    </p>
                  )}
                </div>

                <div className="mt-5 flex gap-2">
                  {alreadyEnrolled ? (
                    <button
                      onClick={() => navigate('/student/course')}
                      className="w-full rounded-lg border border-emerald-300 bg-emerald-50 py-2 text-xs font-semibold text-emerald-800"
                    >
                      Already Enrolled — View My Course
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        setError('');
                        setDlConfirmed(false);
                        setPaymentPlan(course.isPayPerLesson ? 'full' : 'half_split');
                        setSelected(course);
                      }}
                      className="w-full rounded-lg bg-teal-600 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                    >
                      Select Course
                    </button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Course Purchase Confirmation Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-navy-900">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-navy-900 dark:text-white">
                <ShieldCheck className="h-5 w-5 text-teal-600" /> Confirm Course Selection
              </h3>
              <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            {(() => {
              const gstRateBps = settings?.gstRateBps ?? 1800;
              const gstInclusive = settings?.gstInclusive ?? false;
              const gstPct = (gstRateBps / 100).toFixed(gstRateBps % 100 === 0 ? 0 : 2);
              const breakdown = computeInvoiceBreakdown(selected.pricePaise, gstRateBps, gstInclusive);
              return (
                <>
                  <div className="space-y-2 rounded-lg bg-slate-50 p-3.5 text-sm dark:bg-navy-800/60">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Course</span>
                      <strong>{selected.name}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Base Price</span>
                      <strong className="tabular-nums">{formatINR(breakdown.subtotalPaise)}</strong>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">
                        GST {gstPct}% ({gstInclusive ? 'incl.' : 'excl.'})
                      </span>
                      <span className="font-medium tabular-nums">
                        {gstInclusive ? '' : '+'}
                        {formatINR(breakdown.gstPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-2 dark:border-navy-700">
                      <span className="font-semibold text-navy-900 dark:text-white">Final Invoice Total</span>
                      <strong className="text-base tabular-nums text-navy-900 dark:text-white">
                        {formatINR(breakdown.totalPaise)}
                      </strong>
                    </div>
                    <div className="flex justify-between text-xs pt-1">
                      <span className="text-slate-500">Lessons</span>
                      <strong>
                        {selected.includedLessons > 0
                          ? `${selected.includedLessons} × ${selected.durationMin} min`
                          : `Pay/lesson (${selected.durationMin} min)`}
                      </strong>
                    </div>
                  </div>

                  <div className="mt-4">
                    <label className="mb-2 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Payment Plan
                    </label>
                    <div className={`grid gap-2 ${selected.isPayPerLesson ? 'grid-cols-1' : 'grid-cols-2'}`}>
                      <button
                        type="button"
                        onClick={() => setPaymentPlan('full')}
                        className={`rounded-xl border-2 p-3 text-left transition ${
                          paymentPlan === 'full'
                            ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                            : 'border-slate-200 hover:border-slate-300 dark:border-navy-700'
                        }`}
                      >
                        <p className="text-xs font-bold text-navy-900 dark:text-white">Full Payment</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">100% in one transaction</p>
                        <p className="mt-1 text-sm font-bold text-teal-700 dark:text-teal-300 tabular-nums">
                          {formatINR(breakdown.totalPaise)}
                        </p>
                      </button>

                      {!selected.isPayPerLesson && (
                        <button
                          type="button"
                          onClick={() => setPaymentPlan('half_split')}
                          className={`rounded-xl border-2 p-3 text-left transition ${
                            paymentPlan === 'half_split'
                              ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                              : 'border-slate-200 hover:border-slate-300 dark:border-navy-700'
                          }`}
                        >
                          <p className="text-xs font-bold text-navy-900 dark:text-white">Half Payment</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">50% now · 50% later</p>
                          <p className="mt-1 text-sm font-bold text-teal-700 dark:text-teal-300 tabular-nums">
                            {formatINR(breakdown.inst1Paise)} now
                          </p>
                        </button>
                      )}
                    </div>

                    {paymentPlan === 'half_split' && !selected.isPayPerLesson && (
                      <div className="mt-3 rounded-lg border border-teal-200 bg-teal-50/60 p-3 text-xs space-y-1 dark:border-teal-800 dark:bg-teal-950/30">
                        <div className="flex justify-between">
                          <span className="text-teal-900 dark:text-teal-200">Installment 1 (Payable Now)</span>
                          <strong className="tabular-nums">{formatINR(breakdown.inst1Paise)}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-teal-900 dark:text-teal-200">Installment 2 (Remaining Balance)</span>
                          <strong className="tabular-nums">{formatINR(breakdown.inst2Paise)}</strong>
                        </div>
                        <p className="pt-1 text-[11px] text-teal-800/80 dark:text-teal-300/80">
                          Unlocks up to 50% of included practical lessons ({Math.floor(selected.includedLessons / 2)} of {selected.includedLessons}) until Installment 2 is paid.
                        </p>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

            {selected.requiresExistingLicence && (
              <label className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                <input
                  type="checkbox"
                  checked={dlConfirmed}
                  onChange={(e) => setDlConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                <span>I confirm that I already hold a valid driving licence.</span>
              </label>
            )}

            <p className="mt-3 text-[11px] text-slate-500">
              Your course price and lesson count are locked at the time of enrollment. Applicable GST is calculated automatically on your invoice. You can pay securely via <strong>Razorpay Test Mode</strong> on the next screen.
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setSelected(null)}
                disabled={purchasing}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmPurchase}
                disabled={purchasing || (selected.requiresExistingLicence && !dlConfirmed)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                <CreditCard className="h-3.5 w-3.5" />
                {purchasing ? 'Creating Enrollment...' : 'Confirm & Proceed to Payment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
