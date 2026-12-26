import React, { useCallback, useEffect, useState } from "react";
import { Banknote, Download, Edit3, History, List, RefreshCw, Search } from "lucide-react";
import { officeApi } from "../api";
import { downloadCsv, formatDate, formatINR, formatLabel, makeIdemKey } from "../utils";
import { Modal } from "../components/Modal";
import { StatusBadge } from "../components/StatusBadge";

interface LessonEarningRow {
  id: string;
  date: string;
  kind: string;
  learnerId?: string | null;
  actualMinutes: number;
  hourlyRatePaiseSnapshot: number;
  earningsPaise: number;
}

interface InstructorPaymentRow {
  id: string;
  referenceNumber: string;
  instructorId: string;
  amountPaise: number;
  method: string;
  mode: string;
  status: string;
  maskedAccount: string;
  paymentDate: string;
  paidBy: string;
  notes?: string | null;
  failureReason?: string | null;
}

interface PayrollInstructorRow {
  instructorId: string;
  instructorName: string;
  hourlyRatePaise: number;
  completedLessonCount: number;
  excludedLessonCount: number;
  totalActualMinutes: number;
  totalHours: number;
  earningsPaise: number;
  allTimeEarningsPaise: number;
  paidAmountPaise: number;
  processingAmountPaise: number;
  pendingBalancePaise: number;
  paymentStatus: string;
  maskedAccount: string;
  lessons: LessonEarningRow[];
  payments: InstructorPaymentRow[];
}

interface PayrollSummaryResponse {
  fromDate: string;
  toDate: string;
  peerSource: string;
  peerError?: string | null;
  payoutMode: string;
  totalCompletedLessons: number;
  totalMinutes: number;
  totalHours: number;
  totalEarningsPaise: number;
  totalPaidPaise: number;
  totalProcessingPaise: number;
  totalPendingPaise: number;
  instructors: PayrollInstructorRow[];
}

const getTodayIst = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if ((window as any).Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function PayrollPage() {
  const [period, setPeriod] = useState("month");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");
  const [report, setReport] = useState<PayrollSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [rateTarget, setRateTarget] = useState<PayrollInstructorRow | null>(null);
  const [rateForm, setRateForm] = useState({ newRateRupees: "", effectiveDate: getTodayIst(), notes: "" });
  const [savingRate, setSavingRate] = useState(false);

  const [payTarget, setPayTarget] = useState<PayrollInstructorRow | null>(null);
  const [payForm, setPayForm] = useState({ amountRupees: "", method: "simulated_bank", notes: "" });
  const [payIdemKey, setPayIdemKey] = useState("");
  const [paying, setPaying] = useState(false);

  const [historyTarget, setHistoryTarget] = useState<PayrollInstructorRow | null>(null);
  const [lessonsTarget, setLessonsTarget] = useState<PayrollInstructorRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { period };
      if (period === "custom" && fromDate && toDate) {
        params.from = fromDate;
        params.to = toDate;
      }
      if (search.trim()) params.q = search.trim();
      const data = await officeApi.getPayrollSummary(params);
      setReport(data);
    } catch (e: any) {
      setError(e.message || "Failed to load instructor payroll.");
    } finally {
      setLoading(false);
    }
  }, [period, fromDate, toDate, search]);

  useEffect(() => {
    if (period === "custom" && (!fromDate || !toDate)) return;
    load();
  }, [period, fromDate, toDate]);

  const openRateModal = (row: PayrollInstructorRow) => {
    setError(null);
    setRateForm({
      newRateRupees: String((row.hourlyRatePaise / 100).toFixed(2).replace(/\.00$/, "")),
      effectiveDate: getTodayIst(),
      notes: "",
    });
    setRateTarget(row);
  };

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rateTarget || savingRate) return;
    const ratePaise = Math.round(Number(rateForm.newRateRupees) * 100);
    if (!Number.isFinite(ratePaise) || ratePaise <= 0) {
      setError("Hourly rate must be greater than ₹0.");
      return;
    }
    setSavingRate(true);
    setError(null);
    try {
      await officeApi.updateInstructorRate(rateTarget.instructorId, {
        newRatePaise: ratePaise,
        effectiveDate: rateForm.effectiveDate,
        notes: rateForm.notes.trim() || undefined,
      });
      setRateTarget(null);
      setNotice(`Updated hourly rate for ${rateTarget.instructorName} to ${formatINR(ratePaise)}/hr (historical earnings unchanged).`);
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingRate(false);
    }
  };

  const openPayModal = (row: PayrollInstructorRow) => {
    setError(null);
    setPayIdemKey(makeIdemKey(`payout-${row.instructorId}`));
    setPayForm({
      amountRupees: String((row.pendingBalancePaise / 100).toFixed(2).replace(/\.00$/, "")),
      method: "razorpay_test",
      notes: "",
    });
    setPayTarget(row);
  };

  const handleCreatePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || paying) return;
    const amountPaise = Math.round(Number(payForm.amountRupees) * 100);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      setError("Payout amount must be greater than zero.");
      return;
    }
    if (amountPaise > payTarget.pendingBalancePaise) {
      setError(`Amount cannot exceed pending balance of ${formatINR(payTarget.pendingBalancePaise)}.`);
      return;
    }

    setPaying(true);
    setError(null);

    if (payForm.method === "razorpay_test") {
      if (amountPaise < 100) {
        setError("Minimum Razorpay amount is ₹1.00.");
        setPaying(false);
        return;
      }
      try {
        const sdkLoaded = await loadRazorpayScript();
        if (!sdkLoaded || !(window as any).Razorpay) {
          setError("Could not load Razorpay Checkout SDK. Check your internet connection.");
          setPaying(false);
          return;
        }
        const order = await officeApi.createPayrollRazorpayOrder(
          payTarget.instructorId,
          { amountPaise, notes: payForm.notes.trim() || undefined },
          payIdemKey,
        );
        const options = {
          key: order.keyId,
          amount: order.amountPaise,
          currency: order.currency,
          name: order.businessName || "FirstGear Driving School",
          description: `Instructor Payout ${order.referenceNumber} (${order.instructorName})`,
          order_id: order.orderId,
          prefill: { name: order.instructorName },
          theme: { color: "#0d9488" },
          handler: async (resp: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const verified = await officeApi.verifyPayrollRazorpayPayment({
                razorpayOrderId: resp.razorpay_order_id,
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
              });
              setPayTarget(null);
              if (verified.status === "paid") {
                setNotice(
                  `[Razorpay Test Mode] Payout verified & recorded — ${formatINR(order.amountPaise)} · Ref ${order.referenceNumber}.`,
                );
              } else {
                setNotice(verified.message || `Payment status: ${verified.status}`);
              }
              load();
            } catch (err: any) {
              setError(err?.message || "Razorpay payout verification failed.");
              setPayTarget(null);
              load();
            } finally {
              setPaying(false);
            }
          },
          modal: {
            ondismiss: async () => {
              await officeApi.updatePayoutStatus(order.paymentId, {
                status: "failed",
                failureReason: "Checkout cancelled by staff",
              }).catch(() => {});
              setPaying(false);
              setError("Razorpay checkout cancelled. Reserved amount released.");
              load();
            },
          },
        };
        const rzp = new (window as any).Razorpay(options);
        rzp.on("payment.failed", async (resp: any) => {
          await officeApi.updatePayoutStatus(order.paymentId, {
            status: "failed",
            failureReason: resp?.error?.description || "Payment failed",
          }).catch(() => {});
          setPaying(false);
          setError(`Payment failed: ${resp?.error?.description || "Razorpay declined transaction"}`);
          load();
        });
        rzp.open();
      } catch (err: any) {
        setError(err?.message || "Could not start Razorpay checkout.");
        setPaying(false);
      }
      return;
    }

    try {
      const res = await officeApi.createInstructorPayout(
        payTarget.instructorId,
        {
          amountPaise,
          method: payForm.method,
          notes: payForm.notes.trim() || undefined,
        },
        payIdemKey,
      );
      const p = res.payment;
      setPayTarget(null);
      setNotice(
        `${p.mode === "simulated" ? "[Simulated Payout]" : "[RazorpayX Test Mode]"} ${formatINR(
          p.amountPaise,
        )} recorded — Ref ${p.referenceNumber} (${formatLabel(p.status)}).`,
      );
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setPaying(false);
    }
  };

  const handleStatusChange = async (payment: InstructorPaymentRow, newStatus: string) => {
    setError(null);
    try {
      await officeApi.updatePayoutStatus(payment.id, { status: newStatus });
      setNotice(`Payout ${payment.referenceNumber} updated to ${formatLabel(newStatus)}.`);
      setHistoryTarget(null);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const exportCsv = () => {
    if (!report) return;
    downloadCsv(
      `firstgear-payroll-${report.fromDate}-to-${report.toDate}.csv`,
      [
        "Instructor ID",
        "Instructor Name",
        "Hourly Rate (INR/hr)",
        "Completed Lessons",
        "Actual Minutes",
        "Teaching Hours",
        "Period Earnings (INR)",
        "All-Time Paid (INR)",
        "Processing (INR)",
        "Pending Balance (INR)",
        "Payment Status",
        "Payment References",
      ],
      report.instructors.map((i) => [
        i.instructorId,
        i.instructorName,
        (i.hourlyRatePaise / 100).toFixed(2),
        i.completedLessonCount,
        i.totalActualMinutes,
        i.totalHours,
        (i.earningsPaise / 100).toFixed(2),
        (i.paidAmountPaise / 100).toFixed(2),
        (i.processingAmountPaise / 100).toFixed(2),
        (i.pendingBalancePaise / 100).toFixed(2),
        i.paymentStatus,
        i.payments.map((p) => `${p.referenceNumber}:${p.status}`).join(" | "),
      ]),
    );
  };

  return (
    <div>
      {error && (
        <div className="fg-alert fg-alert-error">
          <span>{error}</span>
          <button className="fg-btn fg-btn-sm" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}
      {notice && (
        <div className="fg-alert fg-alert-ok">
          <span>{notice}</span>
          <button className="fg-btn fg-btn-sm" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}
      {report?.peerError && <div className="fg-alert fg-alert-warn">Peer API error: {report.peerError}</div>}

      {/* 6 Summary KPI Cards */}
      <div className="fg-grid-3" style={{ marginBottom: 14 }}>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Total Teaching Hours</div>
          <div className="fg-kpi-val">{report ? `${report.totalHours} hrs` : "—"}</div>
          <div className="fg-kpi-sub">{report ? `${report.totalMinutes} completed min` : ""}</div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Completed Lessons</div>
          <div className="fg-kpi-val">{report ? report.totalCompletedLessons : "—"}</div>
          <div className="fg-kpi-sub">
            {report
              ? `Source: ${report.peerSource === "live" ? "LIVE Operations DB" : `${report.peerSource.toUpperCase()} API`}`
              : ""}
          </div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Total Earnings (Period)</div>
          <div className="fg-kpi-val" style={{ color: "var(--fg-accent)" }}>
            {report ? formatINR(report.totalEarningsPaise) : "—"}
          </div>
          <div className="fg-kpi-sub">Excludes cancelled & RTO slots</div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Total Amount Paid</div>
          <div className="fg-kpi-val" style={{ color: "var(--fg-ok)" }}>
            {report ? formatINR(report.totalPaidPaise) : "—"}
          </div>
          <div className="fg-kpi-sub">
            Mode: {report?.payoutMode === "razorpayx_test" ? "RazorpayX Test Mode" : "Simulated Payout (No Real Transfer)"}
          </div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Pending Payments</div>
          <div className="fg-kpi-val" style={{ color: "var(--fg-bad)" }}>
            {report ? formatINR(report.totalPendingPaise) : "—"}
          </div>
          <div className="fg-kpi-sub">Available to pay</div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Being Processed</div>
          <div className="fg-kpi-val" style={{ color: "var(--fg-info)" }}>
            {report ? formatINR(report.totalProcessingPaise) : "—"}
          </div>
          <div className="fg-kpi-sub">Reserved against double payout</div>
        </div>
      </div>

      <div className="fg-card">
        <div className="fg-card-head">
          <div>
            <h2>Instructor Payroll & Payouts</h2>
            {report && (
              <div style={{ fontSize: 12, color: "var(--fg-muted)", marginTop: 2 }}>
                Period: {formatDate(report.fromDate)} to {formatDate(report.toDate)} · Payouts:{" "}
                {report.payoutMode === "razorpayx_test" ? "RazorpayX Test Mode" : "Simulated Mode (Demo)"}
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="fg-btn" onClick={load} disabled={loading}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button className="fg-btn" onClick={exportCsv} disabled={!report}>
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>

        <div className="fg-toolbar">
          <input
            className="fg-input"
            style={{ maxWidth: 260 }}
            placeholder="Search instructor ID or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && load()}
          />
          <button className="fg-btn" onClick={load}><Search size={14} /> Search</button>
          <select className="fg-select" style={{ width: 145 }} value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="today">Today</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
            <option value="custom">Custom Range</option>
          </select>
          {period === "custom" && (
            <>
              <input className="fg-input" type="date" style={{ width: 155 }} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              <input className="fg-input" type="date" style={{ width: 155 }} value={toDate} onChange={(e) => setToDate(e.target.value)} />
            </>
          )}
        </div>

        {loading ? (
          <div className="fg-empty">Calculating payroll from real lesson records...</div>
        ) : !report || report.instructors.length === 0 ? (
          <div className="fg-empty">No instructor payroll records match this filter.</div>
        ) : (
          <div className="fg-table-wrap">
            <table className="fg-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Instructor</th>
                  <th className="num">Rate/Hr</th>
                  <th className="num">Lessons</th>
                  <th className="num">Min</th>
                  <th className="num">Hours</th>
                  <th className="num">Earnings</th>
                  <th className="num">Paid</th>
                  <th className="num">Pending</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {report.instructors.map((row) => (
                  <tr key={row.instructorId}>
                    <td style={{ fontWeight: 700 }}>{row.instructorId}</td>
                    <td style={{ fontWeight: 600 }}>{row.instructorName}</td>
                    <td className="num">{formatINR(row.hourlyRatePaise)}</td>
                    <td className="num">{row.completedLessonCount}</td>
                    <td className="num">{row.totalActualMinutes}</td>
                    <td className="num">{row.totalHours}</td>
                    <td className="num" style={{ fontWeight: 650 }}>{formatINR(row.earningsPaise)}</td>
                    <td className="num" style={{ color: "var(--fg-ok)" }}>{formatINR(row.paidAmountPaise)}</td>
                    <td className="num" style={{ fontWeight: 700, color: row.pendingBalancePaise > 0 ? "var(--fg-bad)" : "var(--fg-ok)" }}>
                      {formatINR(row.pendingBalancePaise)}
                    </td>
                    <td><StatusBadge value={row.paymentStatus} /></td>
                    <td>
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                        <button className="fg-btn fg-btn-sm" onClick={() => openRateModal(row)} title="Edit Hourly Rate">
                          <Edit3 size={12} /> Rate
                        </button>
                        {row.pendingBalancePaise > 0 && (
                          <button className="fg-btn fg-btn-primary fg-btn-sm" onClick={() => openPayModal(row)}>
                            <Banknote size={12} /> Pay
                          </button>
                        )}
                        <button className="fg-btn fg-btn-sm" onClick={() => setHistoryTarget(row)}>
                          <History size={12} /> Payments
                        </button>
                        <button className="fg-btn fg-btn-sm" onClick={() => setLessonsTarget(row)}>
                          <List size={12} /> Lessons
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Hourly Rate Modal */}
      {rateTarget && (
        <Modal title={`Edit Hourly Rate — ${rateTarget.instructorName} (${rateTarget.instructorId})`} onClose={() => setRateTarget(null)} maxWidth={460}>
          <form onSubmit={handleSaveRate}>
            <p style={{ marginTop: 0, fontSize: 13, color: "var(--fg-muted)" }}>
              Current Rate: <strong>{formatINR(rateTarget.hourlyRatePaise)}/hr</strong>. Changing the rate never modifies previously finalized lesson earnings or past payments.
            </p>
            <div className="fg-form-grid">
              <div className="fg-field">
                <label>New Hourly Rate (₹) *</label>
                <input
                  className="fg-input"
                  type="number"
                  step="1"
                  min="1"
                  max="100000"
                  required
                  value={rateForm.newRateRupees}
                  onChange={(e) => setRateForm({ ...rateForm, newRateRupees: e.target.value })}
                />
              </div>
              <div className="fg-field">
                <label>Effective Date *</label>
                <input
                  className="fg-input"
                  type="date"
                  required
                  value={rateForm.effectiveDate}
                  onChange={(e) => setRateForm({ ...rateForm, effectiveDate: e.target.value })}
                />
              </div>
            </div>
            <div className="fg-field" style={{ marginTop: 12 }}>
              <label>Notes</label>
              <input className="fg-input" placeholder="Optional reason for rate update" value={rateForm.notes} onChange={(e) => setRateForm({ ...rateForm, notes: e.target.value })} />
            </div>
            <div className="fg-modal-foot">
              <button type="button" className="fg-btn" onClick={() => setRateTarget(null)} disabled={savingRate}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary" disabled={savingRate}>
                {savingRate ? "Saving..." : "Save Rate"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Pay Instructor Modal */}
      {payTarget && (
        <Modal title={`Pay Instructor — ${payTarget.instructorName} (${payTarget.instructorId})`} onClose={() => setPayTarget(null)} maxWidth={480}>
          <form onSubmit={handleCreatePayout}>
            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 12, marginBottom: 12, fontSize: 13, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <div>Total Earned: <strong>{formatINR(payTarget.allTimeEarningsPaise)}</strong></div>
              <div>Already Paid: <strong style={{ color: "var(--fg-ok)" }}>{formatINR(payTarget.paidAmountPaise)}</strong></div>
              <div>Account: <strong>{payTarget.maskedAccount}</strong></div>
              <div>Pending Due: <strong style={{ color: "var(--fg-bad)" }}>{formatINR(payTarget.pendingBalancePaise)}</strong></div>
            </div>
            <div className="fg-form-grid">
              <div className="fg-field">
                <label>Payment Amount (₹) *</label>
                <input
                  className="fg-input"
                  type="number"
                  step="0.01"
                  min="1"
                  max={payTarget.pendingBalancePaise / 100}
                  required
                  value={payForm.amountRupees}
                  onChange={(e) => setPayForm({ ...payForm, amountRupees: e.target.value })}
                />
              </div>
              <div className="fg-field">
                <label>Payout Method *</label>
                <select className="fg-select" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                  <option value="razorpay_test">Razorpay Test Mode Checkout</option>
                  <option value="simulated_bank">Simulated Bank Transfer (Demo)</option>
                  <option value="simulated_upi">Simulated UPI (Demo)</option>
                  {report?.payoutMode === "razorpayx_test" && (
                    <option value="razorpayx_test">RazorpayX Payouts (Test Mode)</option>
                  )}
                </select>
              </div>
            </div>
            <div className="fg-field" style={{ marginTop: 12 }}>
              <label>Notes</label>
              <input className="fg-input" placeholder="Optional payout note" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} />
            </div>
            <p style={{ fontSize: 11.5, color: "#0f766e", background: "#f0fdfa", padding: "8px 10px", borderRadius: 6, marginTop: 12 }}>
              {payForm.method === "razorpay_test"
                ? "Opens live Razorpay Standard Checkout (Test Mode) using your test keys. No real money is transferred."
                : payForm.method === "razorpayx_test"
                ? "RazorpayX Test Mode — no real bank money transferred."
                : "Simulated payout mode — clearly marked as demo, NOT a real bank transfer."}
            </p>
            <div className="fg-modal-foot">
              <button type="button" className="fg-btn" onClick={() => setPayTarget(null)} disabled={paying}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary" disabled={paying}>
                {paying ? "Opening Checkout..." : payForm.method === "razorpay_test" ? "Pay via Razorpay" : "Confirm Payout"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Payment History Modal */}
      {historyTarget && (
        <Modal title={`Payment History — ${historyTarget.instructorName} (${historyTarget.instructorId})`} onClose={() => setHistoryTarget(null)} maxWidth={700}>
          {historyTarget.payments.length === 0 ? (
            <div className="fg-empty">No payouts recorded yet for this instructor.</div>
          ) : (
            <table className="fg-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Date</th>
                  <th>Method / Mode</th>
                  <th className="num">Amount</th>
                  <th>Status</th>
                  <th>Update</th>
                </tr>
              </thead>
              <tbody>
                {historyTarget.payments.map((p) => (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 650 }}>{p.referenceNumber}</td>
                    <td>{formatDate(p.paymentDate)}</td>
                    <td>{formatLabel(p.method)} · <span style={{ fontSize: 11, color: "var(--fg-muted)" }}>{p.mode}</span></td>
                    <td className="num" style={{ fontWeight: 650 }}>{formatINR(p.amountPaise)}</td>
                    <td><StatusBadge value={p.status} /></td>
                    <td>
                      <div style={{ display: "flex", gap: 4 }}>
                        {p.status === "processing" && (
                          <>
                            <button className="fg-btn fg-btn-sm" onClick={() => handleStatusChange(p, "paid")}>Mark Paid</button>
                            <button className="fg-btn fg-btn-sm" onClick={() => handleStatusChange(p, "failed")}>Fail</button>
                          </>
                        )}
                        {p.status === "paid" && (
                          <button className="fg-btn fg-btn-sm" onClick={() => handleStatusChange(p, "reversed")}>Reverse</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Modal>
      )}

      {/* Lesson Earnings Breakdown Modal */}
      {lessonsTarget && (
        <Modal title={`Lesson Earnings — ${lessonsTarget.instructorName} (${lessonsTarget.instructorId})`} onClose={() => setLessonsTarget(null)} maxWidth={680}>
          {lessonsTarget.lessons.length === 0 ? (
            <div className="fg-empty">No completed eligible teaching lessons in this period.</div>
          ) : (
            <table className="fg-table">
              <thead>
                <tr>
                  <th>Lesson ID</th>
                  <th>Date</th>
                  <th>Type</th>
                  <th className="num">Minutes</th>
                  <th className="num">Rate Snapshot</th>
                  <th className="num">Earned</th>
                </tr>
              </thead>
              <tbody>
                {lessonsTarget.lessons.map((l) => (
                  <tr key={l.id}>
                    <td style={{ fontWeight: 650 }}>{l.id}</td>
                    <td>{formatDate(l.date)}</td>
                    <td>{formatLabel(l.kind)}</td>
                    <td className="num">{l.actualMinutes}</td>
                    <td className="num">{formatINR(l.hourlyRatePaiseSnapshot)}/hr</td>
                    <td className="num" style={{ fontWeight: 700, color: "var(--fg-ok)" }}>{formatINR(l.earningsPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Modal>
      )}
    </div>
  );
}
