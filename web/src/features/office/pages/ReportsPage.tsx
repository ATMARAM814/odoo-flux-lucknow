import React, { useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { officeApi } from "../api";
import type { OwnerReport } from "../types";
import { downloadCsv, formatINR, formatLabel } from "../utils";
import { BarChart } from "../components/BarChart";

export function ReportsPage({ onOpenLearner }: { onOpenLearner: (id: string) => void }) {
  const [period, setPeriod] = useState("month");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [report, setReport] = useState<OwnerReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (p = period, f = fromDate, t = toDate) => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { period: p };
      if (p === "custom" && f && t) {
        params.from = f;
        params.to = t;
      }
      setReport(await officeApi.getOwnerReport(params));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (period !== "custom") load(period);
  }, [period]);

  const exportCsv = () => {
    if (!report) return;
    downloadCsv(
      `firstgear-owner-report-${report.fromDate}-to-${report.toDate}.csv`,
      ["Metric", "Value"],
      [
        ["Period", `${report.fromDate} to ${report.toDate}`],
        ["Total Enquiries", report.totalEnquiries],
        ["Converted Enquiries", report.convertedEnquiries],
        ["Conversion Rate (%)", report.conversionRatePercent ?? "N/A"],
        ["Active Learners", report.activeLearners],
        ["New Enrollments", report.newEnrollments],
        ["School Income Billed (INR)", (report.schoolIncomeBilledPaise / 100).toFixed(2)],
        ["GST Billed (INR)", (report.gstBilledPaise / 100).toFixed(2)],
        ["Govt Pass-Through Fees (INR)", (report.govtFeePassThroughPaise / 100).toFixed(2)],
        ["Total Collected (INR)", (report.totalCollectedPaise / 100).toFixed(2)],
        ["Outstanding Balance (INR)", (report.outstandingBalancePaise / 100).toFixed(2)],
        ["Instructor Payroll (INR)", (report.instructorPayrollPaise / 100).toFixed(2)],
        ["Fleet Running Costs (INR)", (report.fleetRunningCostsPaise / 100).toFixed(2)],
        ["Fleet Breakdowns", report.fleetBreakdownCount],
        ["First-Attempt Pass Rate (%)", report.firstAttemptPassRatePercent ?? "N/A"],
      ]
    );
  };

  return (
    <div>
      {error && <div className="fg-alert fg-alert-error">{error}</div>}
      {report && Object.keys(report.peerErrors).length > 0 && (
        <div className="fg-alert fg-alert-warn">
          Peer warnings: {Object.entries(report.peerErrors).map(([k, v]) => `${k}: ${v}`).join(" | ")}
        </div>
      )}

      <div className="fg-card fg-no-print" style={{ marginBottom: 18, padding: 14 }}>
        <div className="fg-toolbar" style={{ marginBottom: 0, justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {["today", "week", "month", "custom"].map((p) => (
              <button key={p} className={`fg-btn fg-btn-sm ${period === p ? "fg-btn-primary" : ""}`} onClick={() => setPeriod(p)}>
                {formatLabel(p)}
              </button>
            ))}
            {period === "custom" && (
              <>
                <input className="fg-input" style={{ width: 145 }} type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
                <input className="fg-input" style={{ width: 145 }} type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
                <button className="fg-btn fg-btn-sm fg-btn-primary" onClick={() => load("custom", fromDate, toDate)}>Apply</button>
              </>
            )}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="fg-btn fg-btn-sm" onClick={exportCsv} disabled={!report}><Download size={14} /> CSV</button>
            <button className="fg-btn fg-btn-sm" onClick={() => window.print()} disabled={!report}><Printer size={14} /> Print</button>
          </div>
        </div>
      </div>

      {loading || !report ? (
        <div className="fg-card fg-empty">Loading owner analytics...</div>
      ) : (
        <>
          <div className="fg-grid-4">
            <div className="fg-kpi">
              <div className="fg-kpi-label">Collected Revenue</div>
              <div className="fg-kpi-val" style={{ color: "var(--fg-ok)" }}>{formatINR(report.totalCollectedPaise)}</div>
              <div className="fg-kpi-sub">School billed: {formatINR(report.schoolIncomeBilledPaise)}</div>
            </div>
            <div className="fg-kpi">
              <div className="fg-kpi-label">Outstanding Balance</div>
              <div className="fg-kpi-val" style={{ color: "var(--fg-bad)" }}>{formatINR(report.outstandingBalancePaise)}</div>
              <div className="fg-kpi-sub">{report.unpaidLearners.length} learner(s) with dues</div>
            </div>
            <div className="fg-kpi">
              <div className="fg-kpi-label">Enquiry Conversion</div>
              <div className="fg-kpi-val">{report.conversionRatePercent != null ? `${report.conversionRatePercent}%` : "—"}</div>
              <div className="fg-kpi-sub">{report.convertedEnquiries} / {report.totalEnquiries} enquiries</div>
            </div>
            <div className="fg-kpi">
              <div className="fg-kpi-label">First-Attempt Pass Rate</div>
              <div className="fg-kpi-val" style={{ color: "var(--fg-info)" }}>
                {report.firstAttemptPassRatePercent != null ? `${report.firstAttemptPassRatePercent}%` : "—"}
              </div>
              <div className="fg-kpi-sub">{report.firstAttemptPassed} / {report.firstAttemptTotal} first attempts</div>
            </div>
          </div>

          <div className="fg-grid-4">
            <div className="fg-kpi">
              <div className="fg-kpi-label">Active Learners</div>
              <div className="fg-kpi-val">{report.activeLearners}</div>
              <div className="fg-kpi-sub">{report.newEnrollments} new in period</div>
            </div>
            <div className="fg-kpi">
              <div className="fg-kpi-label">Govt Fees (Pass-Through)</div>
              <div className="fg-kpi-val" style={{ color: "var(--fg-info)" }}>{formatINR(report.govtFeePassThroughPaise)}</div>
              <div className="fg-kpi-sub">Excluded from school income</div>
            </div>
            <div className="fg-kpi">
              <div className="fg-kpi-label">Instructor Payroll</div>
              <div className="fg-kpi-val">{formatINR(report.instructorPayrollPaise)}</div>
              <div className="fg-kpi-sub">Completed teaching minutes</div>
            </div>
            <div className="fg-kpi">
              <div className="fg-kpi-label">Fleet Costs & Breakdowns</div>
              <div className="fg-kpi-val">{formatINR(report.fleetRunningCostsPaise)}</div>
              <div className="fg-kpi-sub">{report.fleetBreakdownCount} breakdown(s)</div>
            </div>
          </div>

          <div className="fg-grid-2" style={{ marginBottom: 18 }}>
            <div className="fg-card" style={{ marginTop: 0 }}>
              <div className="fg-card-head"><h3>Income by Course (Excl. Govt Fees)</h3></div>
              <BarChart
                items={report.incomeByCourse.map((c) => ({
                  label: c.courseCode,
                  value: c.amountPaise,
                  displayValue: formatINR(c.amountPaise),
                  color: "#0a8081",
                }))}
              />
            </div>

            <div className="fg-card" style={{ marginTop: 0 }}>
              <div className="fg-card-head"><h3>Income by Category</h3></div>
              <BarChart
                items={report.incomeByCategory.map((c) => ({
                  label: formatLabel(c.category),
                  value: c.amountPaise,
                  displayValue: formatINR(c.amountPaise),
                  color: "#1f365f",
                }))}
              />
            </div>
          </div>

          <div className="fg-grid-2">
            <div className="fg-card" style={{ marginTop: 0 }}>
              <div className="fg-card-head"><h3>Vehicle Running Costs & Breakdowns</h3></div>
              <div className="fg-table-wrap">
                <table className="fg-table">
                  <thead>
                    <tr><th>Vehicle</th><th className="num">Fuel</th><th className="num">Service</th><th className="num">Total</th><th className="num">Breakdowns</th></tr>
                  </thead>
                  <tbody>
                    {report.fleetCostsByVehicle.length === 0 ? (
                      <tr><td colSpan={5} className="fg-empty">No fleet data.</td></tr>
                    ) : report.fleetCostsByVehicle.map((v) => (
                      <tr key={v.vehicleId}>
                        <td style={{ fontWeight: 700 }}>{v.vehicleId}</td>
                        <td className="num">{formatINR(v.fuelPaise)}</td>
                        <td className="num">{formatINR(v.servicePaise)}</td>
                        <td className="num" style={{ fontWeight: 650 }}>{formatINR(v.totalPaise)}</td>
                        <td className="num">
                          <span className={`fg-badge ${v.breakdownCount > 0 ? "fg-badge-bad" : "fg-badge-ok"}`}>{v.breakdownCount}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="fg-card" style={{ marginTop: 0 }}>
              <div className="fg-card-head"><h3>Unpaid Learners</h3></div>
              <div className="fg-table-wrap">
                <table className="fg-table">
                  <thead>
                    <tr><th>Learner</th><th>Phone</th><th className="num">Invoices</th><th className="num">Pending Due</th></tr>
                  </thead>
                  <tbody>
                    {report.unpaidLearners.length === 0 ? (
                      <tr><td colSpan={4} className="fg-empty">All invoices settled!</td></tr>
                    ) : report.unpaidLearners.map((u) => (
                      <tr key={u.learnerId}>
                        <td>
                          <button
                            style={{ background: "none", border: "none", padding: 0, color: "var(--fg-info)", cursor: "pointer", fontWeight: 600 }}
                            onClick={() => onOpenLearner(u.learnerId)}
                          >
                            {u.learnerName} ({u.learnerId})
                          </button>
                        </td>
                        <td>{u.phone}</td>
                        <td className="num">{u.invoiceCount}</td>
                        <td className="num" style={{ fontWeight: 700, color: "var(--fg-bad)" }}>{formatINR(u.duePaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
