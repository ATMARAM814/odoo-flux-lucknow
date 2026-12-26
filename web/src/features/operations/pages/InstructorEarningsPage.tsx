import { useCallback, useEffect, useRef, useState } from 'react';
import { Printer, RefreshCw, Wallet } from 'lucide-react';
import { officeApi } from '../../office/api';
import { formatDate, formatINR, formatLabel } from '../../office/utils';
import { Badge, Card, ErrorBanner, LoadingState, PageHeader } from '../../../shared/components/ui';

const POLL_INTERVAL_MS = 20_000;

export function InstructorEarningsPage() {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<any | null>(null);
  const inFlightRef = useRef(false);

  const load = useCallback(async (background = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (background) setRefreshing(true);
    else if (!data) setLoading(true);
    else setRefreshing(true);
    try {
      const res = await officeApi.getMyEarnings();
      setData(res);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Unable to load your earnings.');
    } finally {
      inFlightRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [data]);

  useEffect(() => {
    load(false);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load(true);
    }, POLL_INTERVAL_MS);
    const onVis = () => {
      if (document.visibilityState === 'visible') load(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [load]);

  if (loading) return <LoadingState label="Loading your earnings & payments..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="My Earnings & Payments"
          subtitle="Read-only teaching earnings, hourly rate history, and payout receipts."
        />
        <button
          onClick={() => load(false)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => load(false)} />}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs text-slate-500">Current Hourly Rate</p>
              <p className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">
                {formatINR(data.currentHourlyRatePaise)}/hr
              </p>
              <p className="mt-1 text-xs text-slate-500">{data.instructorName} ({data.instructorId})</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Today / Week / Month</p>
              <p className="mt-1 text-lg font-bold text-teal-700 dark:text-teal-300">
                {formatINR(data.todayEarningsPaise)} · {formatINR(data.weekEarningsPaise)} · {formatINR(data.monthEarningsPaise)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.completedLessonCount} lessons · {data.totalHours} hrs total
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Total Received</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">{formatINR(data.totalPaidPaise)}</p>
              <p className="mt-1 text-xs text-slate-500">Account: {data.maskedAccount}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Pending / Processing</p>
              <p className="mt-1 text-2xl font-bold text-rose-600">{formatINR(data.pendingPaise)}</p>
              <p className="mt-1 text-xs text-slate-500">Processing: {formatINR(data.processingPaise)}</p>
            </Card>
          </div>

          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-navy-900 dark:text-white">
              <Wallet className="h-4 w-4 text-teal-600" /> Payment History
            </h2>
            {(!data.payments || data.payments.length === 0) ? (
              <p className="py-6 text-center text-sm text-slate-500">No payouts received yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-slate-500">
                    <tr>
                      <th className="py-2">Reference</th>
                      <th className="py-2">Date</th>
                      <th className="py-2">Mode</th>
                      <th className="py-2 text-right">Amount</th>
                      <th className="py-2">Status</th>
                      <th className="py-2">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.payments.map((p: any) => (
                      <tr key={p.id}>
                        <td className="py-2 font-semibold">{p.referenceNumber}</td>
                        <td className="py-2">{formatDate(p.paymentDate)}</td>
                        <td className="py-2">{p.mode === 'simulated' ? 'Simulated (Demo)' : formatLabel(p.mode)}</td>
                        <td className="py-2 text-right font-bold tabular-nums">{formatINR(p.amountPaise)}</td>
                        <td className="py-2">
                          <Badge tone={p.status === 'paid' ? 'emerald' : p.status === 'failed' || p.status === 'reversed' ? 'rose' : 'amber'}>
                            {formatLabel(p.status)}
                          </Badge>
                        </td>
                        <td className="py-2">
                          <button
                            onClick={() => setReceipt(p)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-50"
                          >
                            <Printer className="h-3 w-3" /> Receipt
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold text-navy-900 dark:text-white">
              Individual Lesson Earnings Breakdown ({data.completedLessonCount})
            </h2>
            {(!data.lessons || data.lessons.length === 0) ? (
              <p className="py-6 text-center text-sm text-slate-500">No completed teaching lessons recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-slate-500">
                    <tr>
                      <th className="py-2">Lesson ID</th>
                      <th className="py-2">Date</th>
                      <th className="py-2">Type</th>
                      <th className="py-2 text-right">Minutes</th>
                      <th className="py-2 text-right">Rate Snapshot</th>
                      <th className="py-2 text-right">Earned</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.lessons.map((l: any) => (
                      <tr key={l.id}>
                        <td className="py-2 font-semibold">{l.id}</td>
                        <td className="py-2">{formatDate(l.date)}</td>
                        <td className="py-2">{formatLabel(l.kind)}</td>
                        <td className="py-2 text-right tabular-nums">{l.actualMinutes}</td>
                        <td className="py-2 text-right tabular-nums">{formatINR(l.hourlyRatePaiseSnapshot)}/hr</td>
                        <td className="py-2 text-right font-bold text-emerald-600 tabular-nums">{formatINR(l.earningsPaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-navy-900">Instructor Payout Receipt</h3>
            <p className="text-xs text-slate-500">FirstGear Driving School · {receipt.mode === 'simulated' ? 'Simulated Demo Payout' : 'RazorpayX Test Mode'}</p>
            <div className="mt-4 space-y-1.5 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Reference</span><strong>{receipt.referenceNumber}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Instructor</span><strong>{data?.instructorName} ({receipt.instructorId})</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Date</span><strong>{formatDate(receipt.paymentDate)}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Account</span><strong>{receipt.maskedAccount}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Status</span><strong>{formatLabel(receipt.status)}</strong></div>
              <div className="flex justify-between border-t pt-2 text-base font-bold"><span>Amount</span><span>{formatINR(receipt.amountPaise)}</span></div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setReceipt(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs">Close</button>
              <button onClick={() => window.print()} className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white">Print</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
