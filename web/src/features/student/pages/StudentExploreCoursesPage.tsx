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
import type { Course, Enrollment } from '../../office/types';
import { Card, ErrorBanner, LoadingState, PageHeader } from '../../../shared/components/ui';

export function StudentExploreCoursesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const learnerId = user?.learnerId || '';

  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selected, setSelected] = useState<Course | null>(null);
  const [paymentPlan, setPaymentPlan] = useState<'full' | 'half_split' | 'installments'>('full');
  const [dlConfirmed, setDlConfirmed] = useState(false);
  const [purchasing, setPurchasing] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, eRes] = await Promise.allSettled([
        apiRequest<Course[]>('/office/courses'),
        learnerId
          ? apiRequest<Enrollment[]>(`/office/enrollments?learnerId=${encodeURIComponent(learnerId)}`)
          : Promise.resolve([] as Enrollment[]),
      ]);
      if (cRes.status === 'fulfilled') {
        setCourses(cRes.value.filter((c) => c.isActive));
      } else {
        setError(cRes.reason?.message || 'Unable to load courses.');
      }
      if (eRes.status === 'fulfilled') {
        setEnrollments(eRes.value);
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
      setNotice(
        `Enrolled in ${enr.courseName} (${enr.id})! An invoice has been generated. Redirecting to Payments & Invoices to complete payment via Razorpay Test Mode...`,
      );
      window.setTimeout(() => {
        navigate('/student/payments');
      }, 1200);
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

            <div className="space-y-2 rounded-lg bg-slate-50 p-3.5 text-sm dark:bg-navy-800/60">
              <div className="flex justify-between">
                <span className="text-slate-500">Course</span>
                <strong>{selected.name}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Course Price</span>
                <strong className="tabular-nums">{formatINR(selected.pricePaise)}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Lessons</span>
                <strong>
                  {selected.includedLessons > 0
                    ? `${selected.includedLessons} × ${selected.durationMin} min`
                    : `Pay/lesson (${selected.durationMin} min)`}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Extra Lesson Rate</span>
                <strong>{formatINR(selected.extraPricePaise)}</strong>
              </div>
            </div>

            <div className="mt-4">
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Payment Plan
              </label>
              <select
                value={paymentPlan}
                onChange={(e) => setPaymentPlan(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
              >
                <option value="full">Full Payment</option>
                {!selected.isPayPerLesson && <option value="half_split">Half Split (2 Installments)</option>}
                {!selected.isPayPerLesson && <option value="installments">Installments</option>}
              </select>
            </div>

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
