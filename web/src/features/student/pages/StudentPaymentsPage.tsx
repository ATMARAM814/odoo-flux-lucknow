import React, { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Printer } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { formatINR, formatShortDate, labelize, studentApi } from '../studentApi';
import type { Invoice } from '../../office/types';
import type { StudentBalance } from '../studentApi';

export function StudentPaymentsPage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [balance, setBalance] = useState<StudentBalance | null>(null);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'upi' | 'card' | 'cash'>('upi');
  const [payRef, setPayRef] = useState('');
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    if (!learnerId) return;
    setLoading(true);
    Promise.allSettled([studentApi.getInvoices(learnerId), studentApi.getBalance(learnerId)]).then(
      ([inv, bal]) => {
        if (inv.status === 'fulfilled') setInvoices(inv.value);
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
    if (!payTarget) return;
    const rupees = Number(payAmount);
    if (!Number.isFinite(rupees) || rupees <= 0) {
      setError('Please enter a valid payment amount greater than ₹0.');
      return;
    }
    const amountPaise = Math.round(rupees * 100);
    if (amountPaise > payTarget.duePaise) {
      setError(`Amount cannot exceed pending due of ${formatINR(payTarget.duePaise)}.`);
      return;
    }
    setPaying(true);
    setError(null);
    setNotice(null);
    try {
      const p = await studentApi.payInvoice(
        payTarget.id,
        {
          amountPaise,
          method: payMethod,
          reference: payRef.trim() || undefined,
        },
        `student-pay-${payTarget.id}-${Date.now()}`,
      );
      setPayTarget(null);
      setPayRef('');
      setNotice(`Payment of ${formatINR(p.amountPaise)} confirmed (Demo Checkout) — Receipt ${p.receiptNumber}.`);
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900 dark:text-white">Payments & Invoices</h1>
        <p className="text-sm text-slate-500">
          View itemized school charges, GST, separate government RTO fees, and pay pending installments securely.
        </p>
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
                  <td className={`px-4 py-3 text-right font-bold tabular-nums ${inv.duePaise > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {formatINR(inv.duePaise)}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                      {labelize(inv.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      {inv.duePaise > 0 && (
                        <button
                          onClick={() => {
                            setPayTarget(inv);
                            setPayAmount(String(inv.duePaise / 100));
                            setPayMethod('upi');
                            setPayRef('');
                            setError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-700"
                        >
                          <CreditCard className="h-3.5 w-3.5" /> Pay Now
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

      {/* Pay Now Modal (Demo Checkout) */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <form
            onSubmit={handlePaySubmit}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-navy-900 space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold text-navy-900 dark:text-white">
                Pay Invoice {payTarget.invoiceNumber}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Pending Due: <strong className="text-rose-600">{formatINR(payTarget.duePaise)}</strong> · Demo payment mode (no real bank charge).
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Amount to Pay (₹)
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
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Payment Method
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as 'upi' | 'card' | 'cash')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
              >
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="cash">Cash (Office Counter)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Transaction Reference (optional)
              </label>
              <input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="e.g., UPI/123456"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={paying}
                className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {paying ? 'Processing...' : `Pay ${payAmount ? `₹${payAmount}` : ''}`}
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
                  <div key={p.id} className="flex justify-between text-xs text-slate-600">
                    <span>{p.receiptNumber} · {p.method.toUpperCase()} {p.reference ? `(${p.reference})` : ''}</span>
                    <span className="tabular-nums">{formatINR(p.amountPaise)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setSelected(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Close</button>
              <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white">
                <Printer className="h-3.5 w-3.5" /> Print Invoice
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
