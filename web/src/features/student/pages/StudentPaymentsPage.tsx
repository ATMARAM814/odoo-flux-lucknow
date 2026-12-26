import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, CreditCard, Printer, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { formatINR, formatShortDate, labelize, studentApi } from '../studentApi';
import type { Invoice } from '../../office/types';
import type { StudentBalance } from '../studentApi';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function StudentPaymentsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const learnerId = user?.learnerId || '';
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [balance, setBalance] = useState<StudentBalance | null>(null);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const autoOpenedRef = useRef(false);

  const load = () => {
    if (!learnerId) return;
    setLoading(true);
    Promise.allSettled([studentApi.getInvoices(learnerId), studentApi.getBalance(learnerId)]).then(
      ([inv, bal]) => {
        if (inv.status === 'fulfilled') {
          setInvoices(inv.value);
          // Auto-open Razorpay modal once when redirected from Explore Courses
          const enrId = searchParams.get('enrollmentId');
          const plan = searchParams.get('plan');
          if (enrId && !autoOpenedRef.current) {
            const match = inv.value.find((i) => i.enrollmentId === enrId && i.duePaise > 0);
            if (match) {
              autoOpenedRef.current = true;
              const inst1 = Math.floor(match.totalPaise / 2);
              const suggestedPaise =
                plan === 'half_split' && match.paidPaise === 0 ? inst1 : match.duePaise;
              setPayTarget(match);
              setPayAmount(String((suggestedPaise / 100).toFixed(2).replace(/\.00$/, '')));
              setSearchParams({}, { replace: true });
            }
          }
        }
        if (bal.status === 'fulfilled') setBalance(bal.value);
        setLoading(false);
      },
    );
  };

  useEffect(() => {
    load();
  }, [learnerId]);

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || paying) return;

    const trimmed = payAmount.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
      setError('Please enter a valid rupee amount (up to 2 decimal places).');
      return;
    }
    const amountPaise = Math.round(Number(trimmed) * 100);
    if (amountPaise < 100) {
      setError('Minimum payment amount for Razorpay is ₹1.00.');
      return;
    }
    if (amountPaise > payTarget.duePaise) {
      setError(`Amount cannot exceed pending due of ${formatINR(payTarget.duePaise)}.`);
      return;
    }

    setPaying(true);
    setError(null);
    setNotice(null);

    try {
      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded || !window.Razorpay) {
        setError('Could not load Razorpay Checkout SDK. Please check your internet connection.');
        setPaying(false);
        return;
      }

      const order = await studentApi.createRazorpayOrder(
        payTarget.id,
        amountPaise,
        `rzp-${payTarget.id}-${amountPaise}-${Date.now()}`,
      );

      const options = {
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: order.businessName || 'FirstGear Driving School',
        description: `Invoice ${order.invoiceNumber} (Test Mode)`,
        order_id: order.orderId,
        prefill: {
          name: order.learnerName || user?.name || '',
          email: order.learnerEmail || user?.email || '',
          contact: order.learnerPhone || '',
        },
        theme: { color: '#0d9488' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verification = await studentApi.verifyRazorpayPayment({
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            setPayTarget(null);
            if (verification.status === 'captured') {
              const receiptNo = verification.payment?.receiptNumber || response.razorpay_payment_id;
              setNotice(
                `Payment verified & recorded (Razorpay Test Mode): ${formatINR(order.amountPaise)} · Receipt ${receiptNo}.`,
              );
            } else if (verification.status === 'pending_capture') {
              setNotice(
                verification.message ||
                  'Payment is authorized and awaiting capture confirmation from Razorpay.',
              );
            } else {
              setNotice(verification.message || 'Payment verification completed.');
            }
            load();
          } catch (err: any) {
            setError(err?.message || 'Payment signature verification failed. Please contact the office.');
            setPayTarget(null);
            load();
          } finally {
            setPaying(false);
          }
        },
        modal: {
          ondismiss: () => {
            setPaying(false);
            setError('Razorpay checkout was cancelled. No payment was recorded.');
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp: any) => {
        setPaying(false);
        const desc = resp?.error?.description || 'Payment failed in Razorpay Checkout.';
        setError(`Payment failed: ${desc}`);
      });
      rzp.open();
    } catch (err: any) {
      setError(err?.message || 'Could not initialize Razorpay payment.');
      setPaying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-navy-900 dark:text-white">Payments & Invoices</h1>
          <p className="text-sm text-slate-500">
            View itemized school charges, GST, separate government RTO fees, and pay full or partial installments securely.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
          <ShieldCheck className="h-3.5 w-3.5" /> Razorpay Test Mode
        </span>
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Balance Cards */}
      <div className="grid gap-4 sm:grid-cols-4">
        {[
          ['Total Billed', formatINR(balance?.totalPaise ?? 0), 'text-navy-900 dark:text-white'],
          ['Paid So Far', formatINR(balance?.paidPaise ?? 0), 'text-emerald-600'],
          ['Pending Balance', formatINR(balance?.duePaise ?? 0), (balance?.duePaise ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'],
          ['Govt Pass-Through', formatINR(balance?.govtFeePaise ?? 0), 'text-teal-600'],
        ].map(([label, val, tone]) => (
          <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-navy-800 dark:bg-navy-900">
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${tone}`}>{val}</p>
          </div>
        ))}
      </div>

      {/* Invoices Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-navy-800 dark:bg-navy-900">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading invoices...</div>
        ) : invoices.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">No invoices generated yet.</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wider text-slate-500 dark:border-navy-800 dark:bg-navy-800/50">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">School</th>
                <th className="px-4 py-3 text-right">GST</th>
                <th className="px-4 py-3 text-right">Govt Fee</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Due</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-4 py-3 font-semibold text-navy-900 dark:text-white">{inv.invoiceNumber}</td>
                  <td className="px-4 py-3">{formatShortDate(inv.issueDate)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(inv.subtotalPaise - inv.discountPaise)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(inv.gstPaise)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-teal-600">{formatINR(inv.govtFeePaise)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatINR(inv.totalPaise)}</td>
                  <td className="px-4 py-3 text-right text-emerald-600 tabular-nums">{formatINR(inv.paidPaise)}</td>
                  <td className={`px-4 py-3 text-right font-bold tabular-nums ${inv.duePaise > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {formatINR(inv.duePaise)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="space-y-1 min-w-[95px]">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        inv.status === 'paid'
                          ? 'bg-emerald-100 text-emerald-700'
                          : inv.status === 'partial'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700 dark:bg-navy-800 dark:text-slate-200'
                      }`}>
                        {inv.status === 'partial' ? 'Partially Paid' : labelize(inv.status)}
                      </span>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-navy-800 overflow-hidden">
                        <div
                          className="h-full bg-teal-600 transition-all"
                          style={{ width: `${inv.totalPaise > 0 ? Math.min(100, Math.round((inv.paidPaise / inv.totalPaise) * 100)) : 0}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      {inv.duePaise > 0 && (
                        <button
                          onClick={() => {
                            setPayTarget(inv);
                            setPayAmount(String((inv.duePaise / 100).toFixed(2).replace(/\.00$/, '')));
                            setError(null);
                            setNotice(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-700 whitespace-nowrap"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          {inv.status === 'partial' ? 'Pay Remaining Amount' : 'Pay Now'}
                        </button>
                      )}
                      <button
                        onClick={() => setSelected(inv)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" /> Receipt
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Razorpay Amount Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <form
            onSubmit={handlePaySubmit}
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-navy-900"
          >
            <div>
              <h3 className="text-lg font-bold text-navy-900 dark:text-white">
                Pay Invoice {payTarget.invoiceNumber}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Total: <strong>{formatINR(payTarget.totalPaise)}</strong> · Paid:{' '}
                <strong className="text-emerald-600">{formatINR(payTarget.paidPaise)}</strong> · Due:{' '}
                <strong className="text-rose-600">{formatINR(payTarget.duePaise)}</strong>
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Installment Amount (₹) — full or partial
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                max={payTarget.duePaise / 100}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
              />
              <div className="mt-1.5 flex gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPayAmount(String((payTarget.duePaise / 100).toFixed(2).replace(/\.00$/, '')))}
                  className="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-50"
                >
                  Full ({formatINR(payTarget.duePaise)})
                </button>
                {payTarget.duePaise >= 200 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPayAmount(String((Math.floor(payTarget.duePaise / 2) / 100).toFixed(2).replace(/\.00$/, '')))
                    }
                    className="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-50"
                  >
                    Half ({formatINR(Math.floor(payTarget.duePaise / 2))})
                  </button>
                )}
              </div>
            </div>
            <p className="rounded-lg bg-teal-50 px-3 py-2 text-[11px] text-teal-800">
              You will be redirected to <strong>Razorpay Standard Checkout (Test Mode)</strong>. No real money is charged.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                disabled={paying}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={paying}
                className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {paying ? 'Opening Checkout...' : `Proceed to Razorpay`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Invoice Detail / Receipt Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b pb-4">
              <div>
                <h2 className="text-lg font-bold text-navy-900">FirstGear Driving School</h2>
                <p className="text-xs text-slate-500">Invoice {selected.invoiceNumber} · {formatShortDate(selected.issueDate)}</p>
              </div>
              <span className="rounded-full bg-teal-50 px-3 py-0.5 text-xs font-bold text-teal-700">{labelize(selected.status)}</span>
            </div>

            <table className="mt-4 w-full text-left text-xs">
              <thead className="border-b text-slate-500">
                <tr>
                  <th className="py-2">Description</th>
                  <th className="py-2">Type</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {selected.items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-2 font-medium">{it.description}</td>
                    <td className="py-2 text-slate-500">{it.isGovtFee ? 'Govt Fee' : labelize(it.category)}</td>
                    <td className="py-2 text-right tabular-nums">{formatINR(it.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="ml-auto mt-4 max-w-xs space-y-1 text-xs">
              <div className="flex justify-between"><span>School Charges</span><span className="tabular-nums">{formatINR(selected.subtotalPaise)}</span></div>
              <div className="flex justify-between"><span>GST ({selected.gstRateBps / 100}%)</span><span className="tabular-nums">{formatINR(selected.gstPaise)}</span></div>
              <div className="flex justify-between text-teal-700"><span>Govt Fees</span><span className="tabular-nums">{formatINR(selected.govtFeePaise)}</span></div>
              <div className="flex justify-between border-t pt-1 text-sm font-bold"><span>Total</span><span className="tabular-nums">{formatINR(selected.totalPaise)}</span></div>
              <div className="flex justify-between text-emerald-600"><span>Paid</span><span className="tabular-nums">{formatINR(selected.paidPaise)}</span></div>
              <div className="flex justify-between font-bold text-rose-600"><span>Pending Due</span><span className="tabular-nums">{formatINR(selected.duePaise)}</span></div>
            </div>

            {selected.payments.length > 0 && (
              <div className="mt-5 border-t pt-3">
                <p className="mb-1.5 text-xs font-semibold text-navy-900">Payment Receipts</p>
                {selected.payments.map((p) => (
                  <div key={p.id} className="flex justify-between py-0.5 text-xs text-slate-600">
                    <span>
                      {p.receiptNumber} · {formatShortDate(p.receivedAt)} ·{' '}
                      <strong>{p.method === 'razorpay' ? 'RAZORPAY (Test)' : p.method.toUpperCase()}</strong>
                      {p.reference ? ` (${p.reference})` : ''}
                    </span>
                    <span className="tabular-nums">{formatINR(p.amountPaise)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setSelected(null)} className="rounded-lg border border-slate-200 px-4 py-1.5 text-xs font-medium">
                Close
              </button>
              <button onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-semibold text-white">
                <Printer className="h-3.5 w-3.5" /> Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
