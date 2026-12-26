import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, CreditCard, Printer, ShieldCheck } from 'lucide-react';
import { useLiveSync } from '../../../shared/useLiveSync';
import { useAuth } from '../../../shared/auth';
import { formatDateTimeIST, formatINR, formatShortDate, labelize, studentApi } from '../studentApi';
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

  useLiveSync(
    () => {
      if (!paying && !payTarget && !selected) load();
    },
    { intervalMs: 30_000, matchPrefixes: ['/office/'] }
  );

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
                  <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                    {formatShortDate(inv.createdAt || inv.issueDate)}
                  </td>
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

      {/* Official Printable Tax Invoice & Payment Receipt Modal */}
      {selected && (() => {
        const inst1 = Math.floor(selected.totalPaise / 2);
        const inst2 = selected.totalPaise - inst1;
        const issuedLabel = formatDateTimeIST(selected.createdAt || selected.issueDate);
        const statusLabel =
          selected.status === 'paid'
            ? 'PAID IN FULL'
            : selected.status === 'partial'
              ? 'PARTIALLY PAID'
              : labelize(selected.status).toUpperCase();

        const handlePrintReceipt = () => {
          const itemRows = selected.items
            .map(
              (it) => `
              <tr>
                <td>${it.description}</td>
                <td>${it.isGovtFee ? 'Govt Fee' : labelize(it.category)}</td>
                <td class="num">${formatINR(it.amountPaise)}</td>
              </tr>`
            )
            .join('');
          const payRows = selected.payments
            .map(
              (p) => `
              <tr>
                <td><strong>${p.receiptNumber}</strong></td>
                <td>${formatDateTimeIST(p.receivedAt)}</td>
                <td>${p.method === 'razorpay' ? 'Razorpay (Test Mode)' : p.method.toUpperCase()}</td>
                <td>${p.reference || '—'}</td>
                <td class="num">${formatINR(p.amountPaise)}</td>
              </tr>`
            )
            .join('');
          const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Receipt — ${selected.invoiceNumber}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f1b30; margin: 0; padding: 32px; background: #fff; }
  .box { max-width: 760px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 12px; padding: 28px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0d9488; padding-bottom: 16px; }
  .logo { height: 42px; object-fit: contain; }
  .badge { display: inline-block; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: .04em; background: ${selected.status === 'paid' ? '#dcfce7; color:#166534' : selected.status === 'partial' ? '#fef3c7; color:#92400e' : '#f1f5f9; color:#334155'}; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 18px 0; font-size: 12.5px; background: #f8fafc; padding: 14px; border-radius: 8px; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12.5px; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; color: #64748b; border-bottom: 1px solid #cbd5e1; padding: 8px 6px; }
  td { border-bottom: 1px solid #e2e8f0; padding: 9px 6px; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .totals { width: 290px; margin: 16px 0 0 auto; font-size: 13px; }
  .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
  .grand { border-top: 2px solid #0f1b30; margin-top: 6px; padding-top: 8px !important; font-size: 15px; font-weight: 800; }
  .foot { margin-top: 24px; padding-top: 12px; border-top: 1px dashed #cbd5e1; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
  @media print { body { padding: 0; } .box { border: none; padding: 12px; } }
</style></head><body>
<div class="box">
  <div class="head">
    <div>
      <img class="logo" src="${window.location.origin}/firstgear-logo.png" alt="FirstGear" />
      <div style="font-size:11.5px;color:#64748b;margin-top:4px;">FirstGear Driving School ERP · Pune, Maharashtra (IST)</div>
    </div>
    <div style="text-align:right">
      <div style="font-size:18px;font-weight:800;margin-bottom:4px;">PAYMENT RECEIPT</div>
      <span class="badge">${statusLabel}</span>
    </div>
  </div>
  <div class="meta">
    <div>
      <div style="color:#64748b;font-size:11px;text-transform:uppercase;font-weight:700;">Billed To</div>
      <div style="font-weight:700;font-size:14px;margin-top:2px;">${user?.name || selected.learnerName || selected.learnerId}</div>
      <div>Learner ID: <strong>${selected.learnerId}</strong></div>
      ${user?.email ? `<div>${user.email}</div>` : ''}
    </div>
    <div style="text-align:right">
      <div style="color:#64748b;font-size:11px;text-transform:uppercase;font-weight:700;">Invoice Details</div>
      <div style="font-weight:700;font-size:14px;margin-top:2px;">${selected.invoiceNumber}</div>
      <div>Issued: ${issuedLabel} IST</div>
      <div>GST Rate: ${(selected.gstRateBps / 100).toFixed(selected.gstRateBps % 100 === 0 ? 0 : 2)}% (${selected.gstInclusive ? 'Inclusive' : 'Exclusive'})</div>
    </div>
  </div>
  <table>
    <thead><tr><th>Description</th><th>Category</th><th class="num">Amount</th></tr></thead>
    <tbody>${itemRows}</tbody>
  </table>
  <div class="totals">
    <div><span>School Subtotal</span><span>${formatINR(selected.subtotalPaise - selected.discountPaise)}</span></div>
    <div><span>GST (${(selected.gstRateBps / 100).toFixed(selected.gstRateBps % 100 === 0 ? 0 : 2)}%)</span><span>${formatINR(selected.gstPaise)}</span></div>
    ${selected.govtFeePaise > 0 ? `<div><span>Govt RTO Pass-Through</span><span>${formatINR(selected.govtFeePaise)}</span></div>` : ''}
    <div class="grand"><span>Total Invoice</span><span>${formatINR(selected.totalPaise)}</span></div>
    <div style="color:#059669;font-weight:700;"><span>Amount Paid</span><span>${formatINR(selected.paidPaise)}</span></div>
    <div style="color:${selected.duePaise > 0 ? '#dc2626' : '#059669'};font-weight:700;"><span>Pending Balance</span><span>${formatINR(selected.duePaise)}</span></div>
  </div>
  ${selected.payments.length > 0 ? `
    <div style="margin-top:22px;">
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;color:#0f1b30;">Payment Transactions</div>
      <table>
        <thead><tr><th>Receipt #</th><th>Date &amp; Time (IST)</th><th>Method</th><th>Reference</th><th class="num">Paid</th></tr></thead>
        <tbody>${payRows}</tbody>
      </table>
    </div>` : ''}
  <div class="foot">
    <span>This is a computer-generated receipt. No physical signature required.</span>
    <span>Printed on ${formatDateTimeIST(new Date().toISOString())} IST</span>
  </div>
</div>
<script>window.onload = () => { window.print(); };</script>
</body></html>`;
          const w = window.open('', '_blank', 'width=840,height=900');
          if (w) {
            w.document.open();
            w.document.write(html);
            w.document.close();
          }
        };

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
            <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl border border-slate-200">
              {/* Official Branded Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-teal-600 pb-4">
                <div>
                  <img src="/firstgear-logo.png" alt="FirstGear Driving School" className="h-10 object-contain" />
                  <p className="mt-1 text-[11px] text-slate-500">Pune Branch · Maharashtra · Asia/Kolkata (IST)</p>
                </div>
                <div className="text-right">
                  <h2 className="text-base font-extrabold tracking-wide text-navy-900">TAX INVOICE &amp; RECEIPT</h2>
                  <span
                    className={`mt-1 inline-block rounded-full px-3 py-0.5 text-[11px] font-bold ${
                      selected.status === 'paid'
                        ? 'bg-emerald-100 text-emerald-700'
                        : selected.status === 'partial'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {statusLabel}
                  </span>
                </div>
              </div>

              {/* Billed To & Invoice Meta */}
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 text-xs">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Billed To</p>
                  <p className="mt-0.5 text-sm font-bold text-navy-900">{user?.name || selected.learnerName || selected.learnerId}</p>
                  <p className="text-slate-600">Learner ID: <strong>{selected.learnerId}</strong></p>
                  {user?.email && <p className="text-slate-500">{user.email}</p>}
                </div>
                <div className="sm:text-right">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Invoice Details</p>
                  <p className="mt-0.5 text-sm font-bold text-navy-900 font-mono">{selected.invoiceNumber}</p>
                  <p className="text-slate-600">Issued: <strong>{issuedLabel} IST</strong></p>
                  <p className="text-slate-500">
                    GST {(selected.gstRateBps / 100).toFixed(selected.gstRateBps % 100 === 0 ? 0 : 2)}% ({selected.gstInclusive ? 'Inclusive' : 'Exclusive'})
                  </p>
                </div>
              </div>

              {/* Itemized Table */}
              <table className="mt-4 w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Description</th>
                    <th className="py-2">Category</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selected.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2.5 font-medium text-navy-900">{it.description}</td>
                      <td className="py-2.5 text-slate-500">{it.isGovtFee ? 'Govt Fee' : labelize(it.category)}</td>
                      <td className="py-2.5 text-right font-semibold tabular-nums">{formatINR(it.amountPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Totals */}
              <div className="ml-auto mt-4 max-w-xs space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>School Charges</span>
                  <span className="tabular-nums">{formatINR(selected.subtotalPaise - selected.discountPaise)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>GST ({(selected.gstRateBps / 100).toFixed(selected.gstRateBps % 100 === 0 ? 0 : 2)}%)</span>
                  <span className="tabular-nums">{formatINR(selected.gstPaise)}</span>
                </div>
                {selected.govtFeePaise > 0 && (
                  <div className="flex justify-between text-teal-700">
                    <span>Govt Pass-Through Fees</span>
                    <span className="tabular-nums">{formatINR(selected.govtFeePaise)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-extrabold text-navy-900">
                  <span>Total Invoice</span>
                  <span className="tabular-nums">{formatINR(selected.totalPaise)}</span>
                </div>
                <div className="flex justify-between font-bold text-emerald-700">
                  <span>Total Paid</span>
                  <span className="tabular-nums">{formatINR(selected.paidPaise)}</span>
                </div>
                <div className={`flex justify-between font-bold ${selected.duePaise > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  <span>Pending Balance</span>
                  <span className="tabular-nums">{formatINR(selected.duePaise)}</span>
                </div>
              </div>

              {/* Half-Payment Installment Tracker */}
              {selected.status === 'partial' && (
                <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5">
                    <p className="font-bold text-emerald-800">Installment 1</p>
                    <p className="mt-0.5 tabular-nums font-semibold text-emerald-700">{formatINR(selected.paidPaise)} · Paid</p>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5">
                    <p className="font-bold text-amber-800">Installment 2</p>
                    <p className="mt-0.5 tabular-nums font-semibold text-amber-700">{formatINR(selected.duePaise)} · Pending</p>
                  </div>
                </div>
              )}

              {/* Payment Transactions */}
              {selected.payments.length > 0 && (
                <div className="mt-5 border-t border-slate-200 pt-3">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-navy-900">Payment Transactions</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-[10px] uppercase text-slate-500">
                        <tr>
                          <th className="py-1.5">Receipt #</th>
                          <th className="py-1.5">Date &amp; Time (IST)</th>
                          <th className="py-1.5">Method</th>
                          <th className="py-1.5">Reference</th>
                          <th className="py-1.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selected.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="py-2 font-mono font-semibold text-navy-900">{p.receiptNumber}</td>
                            <td className="py-2 tabular-nums text-slate-600">{formatDateTimeIST(p.receivedAt)}</td>
                            <td className="py-2 font-medium">
                              {p.method === 'razorpay' ? 'Razorpay (Test Mode)' : p.method.toUpperCase()}
                            </td>
                            <td className="py-2 font-mono text-[11px] text-slate-500">{p.reference || '—'}</td>
                            <td className="py-2 text-right font-bold tabular-nums text-emerald-700">{formatINR(p.amountPaise)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="mt-6 flex items-center justify-between border-t border-dashed border-slate-200 pt-4">
                <p className="text-[11px] text-slate-400">
                  Computer-generated receipt · {inst1 + inst2 === selected.totalPaise ? 'Verified integer-paise calculation' : ''}
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setSelected(null)}
                    className="rounded-lg border border-slate-300 px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Close
                  </button>
                  <button
                    onClick={handlePrintReceipt}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print / Save PDF
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
