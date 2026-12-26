import React, { useEffect, useState } from "react";
import { CreditCard, Plus, Printer, RefreshCw, Settings } from "lucide-react";
import { officeApi } from "../api";
import type { Invoice, Learner, OfficeSettings } from "../types";
import { formatDate, formatINR, formatLabel, makeIdemKey } from "../utils";
import { Modal } from "../components/Modal";
import { StatusBadge } from "../components/StatusBadge";

export function BillingPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [learners, setLearners] = useState<Learner[]>([]);
  const [settings, setSettings] = useState<OfficeSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [printTarget, setPrintTarget] = useState<Invoice | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showNewInvoice, setShowNewInvoice] = useState(false);

  const [payForm, setPayForm] = useState({ amountRupees: "", method: "upi", reference: "", notes: "" });
  const [gstForm, setGstForm] = useState({ gstPercent: "18", gstInclusive: false, extraRupees: "450" });
  const [invForm, setInvForm] = useState({
    learnerId: "",
    category: "extra_lesson",
    description: "Extra Driving Lesson (45 min)",
    amountRupees: "450",
    govtFeeRupees: "0",
    notes: "",
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [invData, setData, learnerData] = await Promise.all([
        officeApi.listInvoices(),
        officeApi.getSettings().catch(() => null),
        officeApi.listLearners().catch(() => []),
      ]);
      setInvoices(invData);
      setLearners(learnerData);
      if (!invForm.learnerId && learnerData.length) {
        setInvForm((f) => ({ ...f, learnerId: learnerData[0].id }));
      }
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
    if (!payTarget) return;
    setError(null);
    try {
      const amountPaise = Math.round(Number(payForm.amountRupees) * 100);
      const p = await officeApi.recordPayment(
        payTarget.id,
        {
          amountPaise,
          method: payForm.method,
          reference: payForm.reference || null,
          notes: payForm.notes || null,
        },
        makeIdemKey(`pay-${payTarget.id}`)
      );
      setPayTarget(null);
      setNotice(`Recorded ${formatINR(p.amountPaise)} via ${p.method.toUpperCase()} — Receipt ${p.receiptNumber}.`);
      load();
    } catch (err: any) {
      setError(err.message);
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

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const items: any[] = [
        {
          category: invForm.category,
          description: invForm.description.trim(),
          quantity: 1,
          unitPricePaise: Math.round(Number(invForm.amountRupees) * 100),
        },
      ];
      const govtPaise = Math.round(Number(invForm.govtFeeRupees || 0) * 100);
      if (govtPaise > 0) {
        items.push({
          category: "govt_fee",
          description: "Government RTO Fee (Pass-through)",
          quantity: 1,
          unitPricePaise: govtPaise,
          isGovtFee: true,
          isTaxable: false,
        });
      }
      const created = await officeApi.createInvoice({
        learnerId: invForm.learnerId,
        items,
        notes: invForm.notes || null,
      });
      setShowNewInvoice(false);
      setNotice(`Created invoice ${created.invoiceNumber} (${formatINR(created.totalPaise)}).`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const totalBilled = invoices.reduce((s, i) => s + i.totalPaise, 0);
  const totalCollected = invoices.reduce((s, i) => s + i.paidPaise, 0);
  const totalDue = invoices.reduce((s, i) => s + i.duePaise, 0);
  const totalGovt = invoices.reduce((s, i) => s + i.govtFeePaise, 0);

  return (
    <div>
      {error && <div className="fg-alert fg-alert-error">{error}</div>}
      {notice && <div className="fg-alert fg-alert-ok">{notice}</div>}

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
                Policy: GST {settings.gstRateBps / 100}% ({settings.gstInclusive ? "inclusive" : "exclusive"}) · Default Extra: {formatINR(settings.extraLessonPricePaise)}
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="fg-btn fg-btn-primary" onClick={() => setShowNewInvoice(true)}>
              <Plus size={14} /> New Invoice
            </button>
            <button className="fg-btn" onClick={handleSyncCharges}>
              <RefreshCw size={14} /> Sync Extra / Refresher Charges
            </button>
            <button className="fg-btn" onClick={() => setShowSettings(true)}>
              <Settings size={14} /> GST Policy
            </button>
          </div>
        </div>

        {loading ? (
          <div className="fg-empty">Loading invoices...</div>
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
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td style={{ fontWeight: 650 }}>{inv.invoiceNumber}</td>
                    <td>{inv.learnerName || inv.learnerId} <span style={{ color: "var(--fg-muted)", fontSize: 12 }}>({inv.learnerId})</span></td>
                    <td>{formatDate(inv.issueDate)}</td>
                    <td className="num">{formatINR(inv.subtotalPaise - inv.discountPaise)}</td>
                    <td className="num">{formatINR(inv.gstPaise)}</td>
                    <td className="num" style={{ color: "var(--fg-info)" }}>{formatINR(inv.govtFeePaise)}</td>
                    <td className="num" style={{ fontWeight: 650 }}>{formatINR(inv.totalPaise)}</td>
                    <td className="num" style={{ color: "var(--fg-ok)" }}>{formatINR(inv.paidPaise)}</td>
                    <td className="num" style={{ fontWeight: 650, color: inv.duePaise > 0 ? "var(--fg-bad)" : "var(--fg-ok)" }}>{formatINR(inv.duePaise)}</td>
                    <td><StatusBadge value={inv.status} /></td>
                    <td>
                      <div style={{ display: "flex", gap: 6 }}>
                        {inv.duePaise > 0 && (
                          <button
                            className="fg-btn fg-btn-primary fg-btn-sm"
                            onClick={async () => {
                              setError(null);
                              try {
                                const res = await officeApi.sendPaymentReminder(inv.id);
                                setNotice(
                                  res.notified
                                    ? `Payment reminder sent to ${inv.learnerName || inv.learnerId}'s Student Portal notifications.`
                                    : `Reminder created: ${res.message}`
                                );
                              } catch (err: any) {
                                setError(err.message);
                              }
                            }}
                          >
                            <CreditCard size={13} /> Send Reminder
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
        <Modal title={`Record Payment — ${payTarget.invoiceNumber}`} onClose={() => setPayTarget(null)} maxWidth={460}>
          <form onSubmit={handleRecordPayment}>
            <p style={{ marginTop: 0, fontSize: 13, color: "var(--fg-muted)" }}>
              Learner: <strong>{payTarget.learnerName}</strong> · Pending Due: <strong>{formatINR(payTarget.duePaise)}</strong>
            </p>
            <div className="fg-form-grid">
              <div className="fg-field">
                <label>Amount (₹)</label>
                <input
                  className="fg-input"
                  type="number"
                  step="0.01"
                  min="1"
                  max={payTarget.duePaise / 100}
                  required
                  value={payForm.amountRupees}
                  onChange={(e) => setPayForm({ ...payForm, amountRupees: e.target.value })}
                />
              </div>
              <div className="fg-field">
                <label>Payment Method</label>
                <select className="fg-select" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                </select>
              </div>
            </div>
            <div className="fg-field" style={{ marginTop: 12 }}>
              <label>Reference / Transaction ID</label>
              <input className="fg-input" placeholder="e.g., UPI/123456" value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} />
            </div>
            <div className="fg-modal-foot">
              <button type="button" className="fg-btn" onClick={() => setPayTarget(null)}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary">Confirm Payment</button>
            </div>
          </form>
        </Modal>
      )}

      {showNewInvoice && (
        <Modal title="Create Manual Invoice" onClose={() => setShowNewInvoice(false)} maxWidth={500}>
          <form onSubmit={handleCreateInvoice}>
            <div className="fg-form-grid">
              <div className="fg-field">
                <label>Learner *</label>
                <select className="fg-select" required value={invForm.learnerId} onChange={(e) => setInvForm({ ...invForm, learnerId: e.target.value })}>
                  {learners.map((l) => <option key={l.id} value={l.id}>{l.id} — {l.name}</option>)}
                </select>
              </div>
              <div className="fg-field">
                <label>Category</label>
                <select className="fg-select" value={invForm.category} onChange={(e) => setInvForm({ ...invForm, category: e.target.value })}>
                  <option value="extra_lesson">Extra Lesson</option>
                  <option value="refresher">Refresher Lesson</option>
                  <option value="licence_service">Licence Assistance Service</option>
                  <option value="course">Course Fee</option>
                </select>
              </div>
              <div className="fg-field">
                <label>School Charge (₹)</label>
                <input className="fg-input" type="number" step="0.01" min={0} required value={invForm.amountRupees} onChange={(e) => setInvForm({ ...invForm, amountRupees: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Govt Pass-Through Fee (₹)</label>
                <input className="fg-input" type="number" step="0.01" min={0} value={invForm.govtFeeRupees} onChange={(e) => setInvForm({ ...invForm, govtFeeRupees: e.target.value })} />
              </div>
            </div>
            <div className="fg-field" style={{ marginTop: 12 }}>
              <label>Description *</label>
              <input className="fg-input" required value={invForm.description} onChange={(e) => setInvForm({ ...invForm, description: e.target.value })} />
            </div>
            <div className="fg-field" style={{ marginTop: 12 }}>
              <label>Notes</label>
              <input className="fg-input" value={invForm.notes} onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })} />
            </div>
            <div className="fg-modal-foot">
              <button type="button" className="fg-btn" onClick={() => setShowNewInvoice(false)}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary">Create Invoice</button>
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

      {printTarget && (
        <Modal title={`Printable Invoice — ${printTarget.invoiceNumber}`} onClose={() => setPrintTarget(null)} maxWidth={700}>
          <div className="fg-invoice-sheet">
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 18 }}>
              <div>
                <h2 style={{ margin: 0 }}>{settings?.schoolName || "FirstGear Driving School"}</h2>
                <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>{settings?.schoolAddress || "FC Road, Pune"}</div>
                <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>GSTIN: {settings?.schoolGstin || "DEMO"}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{printTarget.invoiceNumber}</div>
                <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>Issued: {formatDate(printTarget.issueDate)}</div>
                <div style={{ marginTop: 4 }}><StatusBadge value={printTarget.status} /></div>
              </div>
            </div>

            <div style={{ marginBottom: 14, fontSize: 13 }}>
              <strong>Billed To:</strong> {printTarget.learnerName} ({printTarget.learnerId})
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

            <div style={{ maxWidth: 280, marginLeft: "auto", fontSize: 13 }}>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}><span>School Charges</span><span>{formatINR(printTarget.subtotalPaise)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}><span>GST ({printTarget.gstRateBps / 100}% {printTarget.gstInclusive ? "incl." : "excl."})</span><span>{formatINR(printTarget.gstPaise)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", color: "var(--fg-info)" }}><span>Government Fees</span><span>{formatINR(printTarget.govtFeePaise)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderTop: "1px solid #111827", fontWeight: 700, fontSize: 15 }}><span>Total</span><span>{formatINR(printTarget.totalPaise)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", color: "var(--fg-ok)" }}><span>Paid</span><span>{formatINR(printTarget.paidPaise)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", fontWeight: 700, color: printTarget.duePaise > 0 ? "var(--fg-bad)" : "var(--fg-ok)" }}><span>Balance Due</span><span>{formatINR(printTarget.duePaise)}</span></div>
            </div>

            {printTarget.payments.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <div style={{ fontWeight: 650, fontSize: 12.5, marginBottom: 6 }}>Payment Receipts</div>
                {printTarget.payments.map((p) => (
                  <div key={p.id} style={{ fontSize: 12, color: "var(--fg-muted)", display: "flex", justifyContent: "space-between" }}>
                    <span>{p.receiptNumber} · {p.method.toUpperCase()} {p.reference ? `(${p.reference})` : ""}</span>
                    <span>{formatINR(p.amountPaise)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="fg-modal-foot fg-no-print">
            <button className="fg-btn" onClick={() => setPrintTarget(null)}>Close</button>
            <button className="fg-btn fg-btn-primary" onClick={() => window.print()}><Printer size={14} /> Print Invoice</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
