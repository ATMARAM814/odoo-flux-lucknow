import React, { useEffect, useState } from "react";
import { Bell, Printer, RefreshCw, Search, Settings } from "lucide-react";
import { useLiveSync } from "../../../shared/useLiveSync";
import { formatDateIst, formatDateTimeIst } from "../../../shared/dateUtils";
import { officeApi } from "../api";
import type { Invoice, OfficeSettings } from "../types";
import { formatDate, formatINR, formatLabel, makeIdemKey } from "../utils";
import { Modal } from "../components/Modal";
import { StatusBadge } from "../components/StatusBadge";

const getTodayIst = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export function BillingPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [settings, setSettings] = useState<OfficeSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [printTarget, setPrintTarget] = useState<Invoice | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const todayIst = getTodayIst();
  const [payForm, setPayForm] = useState({
    amountRupees: "",
    method: "upi",
    reference: "",
    paymentDate: todayIst,
    notes: "",
  });
  const [gstForm, setGstForm] = useState({ gstPercent: "18", gstInclusive: false, extraRupees: "450" });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [invData, setData] = await Promise.all([
        officeApi.listInvoices(),
        officeApi.getSettings().catch(() => null),
      ]);
      setInvoices(invData);
      if (setData) {
        setSettings(setData);
        setGstForm({
          gstPercent: String(setData.gstRateBps / 100),
          gstInclusive: setData.gstInclusive,
          extraRupees: String(setData.extraLessonPricePaise / 100),
        });
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useLiveSync(
    () => {
      if (!printTarget && !showSettings && !submitting) load();
    },
    { intervalMs: 30_000, matchPrefixes: ["/office/"] }
  );

  const openPayModal = (inv: Invoice) => {
    setError(null);
    setPayForm({
      amountRupees: String((inv.duePaise / 100).toFixed(2).replace(/\.00$/, "")),
      method: "upi",
      reference: "",
      paymentDate: getTodayIst(),
      notes: "",
    });
    setPayTarget(inv);
  };

  const handleSyncCharges = async () => {
    setError(null);
    try {
      const res = await officeApi.syncCharges();
      if (res.peerError) {
        setError(`Peer sync failed: ${res.peerError}`);
      } else {
        setNotice(`Synced ${res.importedCount} new billable lesson(s). Skipped ${res.skippedDuplicates} duplicate(s) and ${res.skippedNonBillable} non-billable.`);
      }
      load();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || submitting) return;
    setError(null);

    const amountPaise = Math.round(Number(payForm.amountRupees) * 100);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      setError("Payment amount must be greater than zero.");
      return;
    }
    if (amountPaise > payTarget.duePaise) {
      setError(`Payment cannot exceed remaining balance of ${formatINR(payTarget.duePaise)}.`);
      return;
    }
    if (payForm.paymentDate && payForm.paymentDate > getTodayIst()) {
      setError("Payment date cannot be in the future.");
      return;
    }

    setSubmitting(true);
    try {
      const receivedAt = payForm.paymentDate
        ? `${payForm.paymentDate}T12:00:00+05:30`
        : undefined;
      const p = await officeApi.recordPayment(
        payTarget.id,
        {
          amountPaise,
          method: payForm.method,
          reference: payForm.reference.trim() || null,
          receivedAt,
          notes: payForm.notes.trim() || null,
        },
        makeIdemKey(`pay-${payTarget.id}`)
      );
      setPayTarget(null);
      setNotice(`Recorded ${formatINR(p.amountPaise)} via ${p.method.toUpperCase()} — Receipt ${p.receiptNumber}.`);
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await officeApi.updateSettings({
        gstRateBps: Math.round(Number(gstForm.gstPercent) * 100),
        gstInclusive: gstForm.gstInclusive,
        extraLessonPricePaise: Math.round(Number(gstForm.extraRupees) * 100),
      });
      setShowSettings(false);
      setNotice("GST & billing policy updated for future invoices.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const filteredInvoices = invoices.filter((inv) => {
    if (statusFilter && inv.status !== statusFilter) return false;
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      const hay = `${inv.invoiceNumber} ${inv.learnerId} ${inv.learnerName || ""} ${inv.issueDate}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  const totalBilled = invoices.reduce((s, i) => s + i.totalPaise, 0);
  const totalCollected = invoices.reduce((s, i) => s + i.paidPaise, 0);
  const totalDue = invoices.reduce((s, i) => s + i.duePaise, 0);
  const totalGovt = invoices.reduce((s, i) => s + i.govtFeePaise, 0);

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

      <div className="fg-grid-4">
        <div className="fg-kpi">
          <div className="fg-kpi-label">Total Billed (incl. Govt)</div>
          <div className="fg-kpi-val">{formatINR(totalBilled)}</div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Collected</div>
          <div className="fg-kpi-val" style={{ color: "var(--fg-ok)" }}>{formatINR(totalCollected)}</div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Pending Balance</div>
          <div className="fg-kpi-val" style={{ color: "var(--fg-bad)" }}>{formatINR(totalDue)}</div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Govt Pass-Through Fees</div>
          <div className="fg-kpi-val" style={{ color: "var(--fg-info)" }}>{formatINR(totalGovt)}</div>
        </div>
      </div>

      <div className="fg-card">
        <div className="fg-card-head">
          <div>
            <h2>Invoices & Payments</h2>
            {settings && (
              <div style={{ fontSize: 12, color: "var(--fg-muted)", marginTop: 2 }}>
                Policy for new charges: GST {settings.gstRateBps / 100}% ({settings.gstInclusive ? "inclusive" : "exclusive"}) · Default Extra: {formatINR(settings.extraLessonPricePaise)}
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="fg-btn" onClick={handleSyncCharges}>
              <RefreshCw size={14} /> Sync Extra / Refresher Charges
            </button>
            <button className="fg-btn" onClick={() => setShowSettings(true)}>
              <Settings size={14} /> GST Policy
            </button>
          </div>
        </div>

        <div className="fg-toolbar">
          <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 320 }}>
            <input
              className="fg-input"
              placeholder="Search learner, ID, invoice #..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select
            className="fg-select"
            style={{ width: 155 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partial</option>
            <option value="paid">Paid</option>
          </select>
          {(q || statusFilter) && (
            <button className="fg-btn fg-btn-sm" onClick={() => { setQ(""); setStatusFilter(""); }}>
              <Search size={13} /> Clear
            </button>
          )}
        </div>

        {loading ? (
          <div className="fg-empty">Loading invoices...</div>
        ) : filteredInvoices.length === 0 ? (
          <div className="fg-empty">No invoices match your filter.</div>
        ) : (
          <div className="fg-table-wrap">
            <table className="fg-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Learner</th>
                  <th>Date</th>
                  <th className="num">School</th>
                  <th className="num">GST</th>
                  <th className="num">Govt Fee</th>
                  <th className="num">Total</th>
                  <th className="num">Paid</th>
                  <th className="num">Due</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((inv) => (
                  <tr key={inv.id}>
                    <td style={{ fontWeight: 650 }}>{inv.invoiceNumber}</td>
                    <td>{inv.learnerName || inv.learnerId} <span style={{ color: "var(--fg-muted)", fontSize: 12 }}>({inv.learnerId})</span></td>
                    <td>{formatDateIst(inv.createdAt || inv.issueDate)}</td>
                    <td className="num">{formatINR(inv.subtotalPaise - inv.discountPaise)}</td>
                    <td className="num">{formatINR(inv.gstPaise)}</td>
                    <td className="num" style={{ color: "var(--fg-info)" }}>{formatINR(inv.govtFeePaise)}</td>
                    <td className="num" style={{ fontWeight: 650 }}>{formatINR(inv.totalPaise)}</td>
                    <td className="num" style={{ color: "var(--fg-ok)" }}>{formatINR(inv.paidPaise)}</td>
                    <td className="num" style={{ fontWeight: 650, color: inv.duePaise > 0 ? "var(--fg-bad)" : "var(--fg-ok)" }}>{formatINR(inv.duePaise)}</td>
                    <td><StatusBadge value={inv.status} /></td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {inv.duePaise > 0 && (
                          <button
                            className="fg-btn fg-btn-sm"
                            onClick={async () => {
                              setError(null);
                              try {
                                const res = await officeApi.sendPaymentReminder(inv.id);
                                setNotice(
                                  res.notified
                                    ? `Payment reminder sent to ${inv.learnerName || inv.learnerId}'s Student Portal notifications.`
                                    : `Could not send reminder: ${res.message}`
                                );
                              } catch (err: any) {
                                setError(err.message);
                              }
                            }}
                          >
                            <Bell size={13} /> Remind
                          </button>
                        )}
                        <button className="fg-btn fg-btn-sm" onClick={() => setPrintTarget(inv)}>
                          <Printer size={13} /> History / Print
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

      {payTarget && (
        <Modal title={`Record Payment — ${payTarget.invoiceNumber}`} onClose={() => setPayTarget(null)} maxWidth={500}>
          <form onSubmit={handleRecordPayment}>
            <div
              style={{
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: 8,
                padding: 12,
                marginBottom: 14,
                fontSize: 13,
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 6,
              }}
            >
              <div>Learner: <strong>{payTarget.learnerName || payTarget.learnerId}</strong></div>
              <div>Invoice: <strong>{payTarget.invoiceNumber}</strong></div>
              <div>Total: <strong>{formatINR(payTarget.totalPaise)}</strong></div>
              <div>Already Paid: <strong style={{ color: "var(--fg-ok)" }}>{formatINR(payTarget.paidPaise)}</strong></div>
              <div style={{ gridColumn: "1 / -1", borderTop: "1px solid #e2e8f0", paddingTop: 6 }}>
                Remaining Balance: <strong style={{ color: "var(--fg-bad)" }}>{formatINR(payTarget.duePaise)}</strong>
              </div>
            </div>
            <div className="fg-form-grid">
              <div className="fg-field">
                <label>Amount (₹) *</label>
                <input
                  className="fg-input"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={payTarget.duePaise / 100}
                  required
                  value={payForm.amountRupees}
                  onChange={(e) => setPayForm({ ...payForm, amountRupees: e.target.value })}
                />
              </div>
              <div className="fg-field">
                <label>Payment Method *</label>
                <select className="fg-select" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                </select>
              </div>
              <div className="fg-field">
                <label>Payment Date *</label>
                <input
                  className="fg-input"
                  type="date"
                  required
                  max={todayIst}
                  value={payForm.paymentDate}
                  onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
                />
              </div>
              <div className="fg-field">
                <label>Reference / Transaction ID</label>
                <input
                  className="fg-input"
                  placeholder="e.g., UPI/123456"
                  value={payForm.reference}
                  onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                />
              </div>
            </div>
            <div className="fg-field" style={{ marginTop: 12 }}>
              <label>Notes</label>
              <input
                className="fg-input"
                placeholder="Optional payment note"
                value={payForm.notes}
                onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
              />
            </div>
            <div className="fg-modal-foot">
              <button type="button" className="fg-btn" onClick={() => setPayTarget(null)} disabled={submitting}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary" disabled={submitting}>
                {submitting ? "Recording..." : "Confirm Payment"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showSettings && (
        <Modal title="Configure GST & Billing Policy" onClose={() => setShowSettings(false)} maxWidth={440}>
          <form onSubmit={handleSaveSettings}>
            <div className="fg-field">
              <label>GST Rate (%)</label>
              <input className="fg-input" type="number" step="0.5" min={0} max={50} value={gstForm.gstPercent} onChange={(e) => setGstForm({ ...gstForm, gstPercent: e.target.value })} />
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 12, fontSize: 13 }}>
              <input type="checkbox" checked={gstForm.gstInclusive} onChange={(e) => setGstForm({ ...gstForm, gstInclusive: e.target.checked })} />
              Listed course prices are GST-inclusive
            </label>
            <div className="fg-field" style={{ marginTop: 12 }}>
              <label>Default Extra Lesson Price (₹)</label>
              <input className="fg-input" type="number" min={0} value={gstForm.extraRupees} onChange={(e) => setGstForm({ ...gstForm, extraRupees: e.target.value })} />
            </div>
            <div className="fg-modal-foot">
              <button type="button" className="fg-btn" onClick={() => setShowSettings(false)}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary">Save Policy</button>
            </div>
          </form>
        </Modal>
      )}

      {printTarget && (() => {
        const issuedLabel = formatDateTimeIst(printTarget.createdAt || printTarget.issueDate);
        const gstPct = (printTarget.gstRateBps / 100).toFixed(printTarget.gstRateBps % 100 === 0 ? 0 : 2);
        const statusText =
          printTarget.status === "paid"
            ? "PAID IN FULL"
            : printTarget.status === "partial"
              ? "PARTIALLY PAID"
              : formatLabel(printTarget.status).toUpperCase();

        const handleStandalonePrint = () => {
          const itemRows = printTarget.items
            .map(
              (it) => `<tr><td>${it.description}</td><td>${it.isGovtFee ? "Govt Pass-Through" : formatLabel(it.category)}</td><td class="num">${it.quantity}</td><td class="num">${formatINR(it.amountPaise)}</td></tr>`
            )
            .join("");
          const payRows = printTarget.payments
            .map(
              (p) => `<tr><td><strong>${p.receiptNumber}</strong></td><td>${formatDateTimeIst(p.receivedAt)} IST</td><td>${p.method === "razorpay" ? "Razorpay (Test Mode)" : p.method.toUpperCase()}</td><td>${p.reference || "—"}</td><td class="num">${formatINR(p.amountPaise)}</td></tr>`
            )
            .join("");
          const html = `<!doctype html><html><head><meta charset="utf-8"><title>Invoice — ${printTarget.invoiceNumber}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f1b30; margin: 0; padding: 32px; background: #fff; }
  .box { max-width: 780px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 12px; padding: 28px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0d9488; padding-bottom: 16px; }
  .logo { height: 42px; object-fit: contain; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 18px 0; font-size: 12.5px; background: #f8fafc; padding: 14px; border-radius: 8px; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12.5px; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; color: #64748b; border-bottom: 1px solid #cbd5e1; padding: 8px 6px; }
  td { border-bottom: 1px solid #e2e8f0; padding: 9px 6px; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .totals { width: 300px; margin: 16px 0 0 auto; font-size: 13px; }
  .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
  .grand { border-top: 2px solid #0f1b30; margin-top: 6px; padding-top: 8px !important; font-size: 15px; font-weight: 800; }
  @media print { body { padding: 0; } .box { border: none; padding: 12px; } }
</style></head><body><div class="box">
  <div class="head">
    <div><img class="logo" src="${window.location.origin}/firstgear-logo.png" alt="FirstGear" />
    <div style="font-size:11.5px;color:#64748b;margin-top:4px;">${settings?.schoolAddress || "Pune, Maharashtra"} · GSTIN: ${settings?.schoolGstin || "DEMO"}</div></div>
    <div style="text-align:right"><div style="font-size:18px;font-weight:800;">TAX INVOICE &amp; RECEIPT</div>
    <div style="font-size:11px;font-weight:700;margin-top:4px;color:${printTarget.status === "paid" ? "#166534" : printTarget.status === "partial" ? "#92400e" : "#334155"};">${statusText}</div></div>
  </div>
  <div class="meta">
    <div><div style="color:#64748b;font-size:10.5px;font-weight:700;text-transform:uppercase;">Billed To</div>
    <div style="font-weight:700;font-size:14px;margin-top:2px;">${printTarget.learnerName || printTarget.learnerId}</div>
    <div>Learner ID: <strong>${printTarget.learnerId}</strong></div></div>
    <div style="text-align:right"><div style="color:#64748b;font-size:10.5px;font-weight:700;text-transform:uppercase;">Invoice Details</div>
    <div style="font-weight:700;font-size:14px;margin-top:2px;">${printTarget.invoiceNumber}</div>
    <div>Issued: ${issuedLabel} IST</div>
    <div>GST: ${gstPct}% (${printTarget.gstInclusive ? "Inclusive" : "Exclusive"})</div></div>
  </div>
  <table><thead><tr><th>Description</th><th>Category</th><th class="num">Qty</th><th class="num">Amount</th></tr></thead><tbody>${itemRows}</tbody></table>
  <div class="totals">
    <div><span>School Subtotal</span><span>${formatINR(printTarget.subtotalPaise - printTarget.discountPaise)}</span></div>
    <div><span>GST (${gstPct}%)</span><span>${formatINR(printTarget.gstPaise)}</span></div>
    ${printTarget.govtFeePaise > 0 ? `<div><span>Govt RTO Pass-Through</span><span>${formatINR(printTarget.govtFeePaise)}</span></div>` : ""}
    <div class="grand"><span>Total Bill</span><span>${formatINR(printTarget.totalPaise)}</span></div>
    <div style="color:#059669;font-weight:700;"><span>Amount Paid</span><span>${formatINR(printTarget.paidPaise)}</span></div>
    <div style="color:${printTarget.duePaise > 0 ? "#dc2626" : "#059669"};font-weight:700;"><span>Remaining Balance</span><span>${formatINR(printTarget.duePaise)}</span></div>
  </div>
  ${printTarget.payments.length > 0 ? `<div style="margin-top:22px;"><div style="font-size:12px;font-weight:800;text-transform:uppercase;">Payment History</div><table><thead><tr><th>Receipt #</th><th>Date &amp; Time (IST)</th><th>Method</th><th>Reference</th><th class="num">Paid</th></tr></thead><tbody>${payRows}</tbody></table></div>` : ""}
</div><script>window.onload = () => { window.print(); };</script></body></html>`;
          const w = window.open("", "_blank", "width=840,height=900");
          if (w) {
            w.document.open();
            w.document.write(html);
            w.document.close();
          }
        };

        return (
          <Modal title={`Invoice & Payment History — ${printTarget.invoiceNumber}`} onClose={() => setPrintTarget(null)} maxWidth={740}>
            <div className="fg-invoice-sheet">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "2px solid #0d9488", paddingBottom: 14, marginBottom: 14 }}>
                <div>
                  <img src="/firstgear-logo.png" alt="FirstGear" style={{ height: 38, objectFit: "contain" }} />
                  <div style={{ fontSize: 11.5, color: "var(--fg-muted)", marginTop: 4 }}>{settings?.schoolAddress || "Pune, Maharashtra"} · GSTIN: {settings?.schoolGstin || "DEMO"}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{printTarget.invoiceNumber}</div>
                  <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>Issued: {issuedLabel} IST</div>
                  <div style={{ marginTop: 4 }}><StatusBadge value={printTarget.status} /></div>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 14, padding: 12, borderRadius: 10, background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: 13 }}>
                <div>
                  <div style={{ fontSize: 11, color: "var(--fg-muted)" }}>TOTAL BILL</div>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>{formatINR(printTarget.totalPaise)}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "var(--fg-muted)" }}>PAID SO FAR</div>
                  <div style={{ fontWeight: 800, fontSize: 16, color: "var(--fg-ok)" }}>{formatINR(printTarget.paidPaise)}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "var(--fg-muted)" }}>REMAINING DUE</div>
                  <div style={{ fontWeight: 800, fontSize: 16, color: printTarget.duePaise > 0 ? "var(--fg-bad)" : "var(--fg-ok)" }}>{formatINR(printTarget.duePaise)}</div>
                </div>
              </div>

              <div style={{ marginBottom: 12, fontSize: 13 }}>
                <strong>Billed To:</strong> {printTarget.learnerName || printTarget.learnerId} ({printTarget.learnerId})
              </div>

              <table className="fg-table" style={{ marginBottom: 14 }}>
                <thead>
                  <tr><th>Description</th><th>Category</th><th className="num">Qty</th><th className="num">Amount</th></tr>
                </thead>
                <tbody>
                  {printTarget.items.map((it) => (
                    <tr key={it.id}>
                      <td>{it.description}</td>
                      <td>{it.isGovtFee ? "Govt Pass-Through" : formatLabel(it.category)}</td>
                      <td className="num">{it.quantity}</td>
                      <td className="num">{formatINR(it.amountPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ maxWidth: 290, marginLeft: "auto", fontSize: 12.5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}><span>School Charges</span><span>{formatINR(printTarget.subtotalPaise - printTarget.discountPaise)}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}><span>GST ({gstPct}% {printTarget.gstInclusive ? "incl." : "excl."})</span><span>{formatINR(printTarget.gstPaise)}</span></div>
                {printTarget.govtFeePaise > 0 && <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", color: "var(--fg-info)" }}><span>Government Fees</span><span>{formatINR(printTarget.govtFeePaise)}</span></div>}
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderTop: "1px solid #0f1b30", fontWeight: 800, fontSize: 14 }}><span>Total Bill</span><span>{formatINR(printTarget.totalPaise)}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "2px 0", color: "var(--fg-ok)", fontWeight: 700 }}><span>Amount Paid</span><span>{formatINR(printTarget.paidPaise)}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "2px 0", fontWeight: 700, color: printTarget.duePaise > 0 ? "var(--fg-bad)" : "var(--fg-ok)" }}><span>Remaining Balance</span><span>{formatINR(printTarget.duePaise)}</span></div>
              </div>

              <div style={{ marginTop: 18 }}>
                <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 6 }}>Payment History ({printTarget.payments.length})</div>
                {printTarget.payments.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>No payments recorded yet.</div>
                ) : (
                  <table className="fg-table">
                    <thead><tr><th>Receipt #</th><th>Date &amp; Time (IST)</th><th>Method</th><th>Reference</th><th className="num">Amount</th></tr></thead>
                    <tbody>
                      {printTarget.payments.map((p) => (
                        <tr key={p.id}>
                          <td style={{ fontWeight: 600 }}>{p.receiptNumber}</td>
                          <td>{formatDateTimeIst(p.receivedAt)}</td>
                          <td>{p.method === "razorpay" ? "Razorpay (Test Mode)" : p.method.toUpperCase()}</td>
                          <td style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>{p.reference || "—"}</td>
                          <td className="num" style={{ fontWeight: 700, color: "var(--fg-ok)" }}>{formatINR(p.amountPaise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
            <div className="fg-modal-foot fg-no-print">
              <button className="fg-btn" onClick={() => setPrintTarget(null)}>Close</button>
              <button className="fg-btn fg-btn-primary" onClick={handleStandalonePrint}><Printer size={14} /> Print / Save PDF</button>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}
