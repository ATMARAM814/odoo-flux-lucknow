import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { officeApi } from "../api";
import type { PayrollReport } from "../types";
import { downloadCsv, formatINR } from "../utils";

export function PayrollPage() {
  const [period, setPeriod] = useState("month");
  const [report, setReport] = useState<PayrollReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (p = period) => {
    setLoading(true);
    setError(null);
    try {
      setReport(await officeApi.getPayroll({ period: p }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(period);
  }, [period]);

  const exportCsv = () => {
    if (!report) return;
    downloadCsv(
      `firstgear-payroll-${report.fromDate}-to-${report.toDate}.csv`,
      ["Instructor ID", "Name", "Rate (INR/hr)", "Completed Lessons", "Excluded", "Actual Minutes", "Hours", "Earnings (INR)"],
      report.instructors.map((i) => [
        i.instructorId,
        i.instructorName,
        (i.hourlyRatePaise / 100).toFixed(2),
        i.completedLessonCount,
        i.excludedLessonCount,
        i.totalActualMinutes,
        i.totalHours,
        (i.earningsPaise / 100).toFixed(2),
      ])
    );
  };

  return (
    <div>
      {error && <div className="fg-alert fg-alert-error">{error}</div>}
      {report?.peerError && <div className="fg-alert fg-alert-warn">Peer API error: {report.peerError}</div>}

      <div className="fg-grid-3" style={{ marginBottom: 18 }}>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Total Teaching Hours</div>
          <div className="fg-kpi-val">{report ? `${report.totalHours} hrs` : "—"}</div>
          <div className="fg-kpi-sub">{report ? `${report.totalMinutes} completed teaching minutes` : ""}</div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Total Instructor Payroll</div>
          <div className="fg-kpi-val" style={{ color: "var(--fg-accent)" }}>
            {report ? formatINR(report.totalEarningsPaise) : "—"}
          </div>
          <div className="fg-kpi-sub">Excludes cancelled & non-teaching RTO slots</div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Data Source</div>
          <div className="fg-kpi-val" style={{ fontSize: 18, marginTop: 4 }}>
            {report ? `${report.peerSource.toUpperCase()} Operations API` : "—"}
          </div>
          <div className="fg-kpi-sub">{report ? `${report.fromDate} to ${report.toDate}` : ""}</div>
        </div>
      </div>

      <div className="fg-card">
        <div className="fg-card-head">
          <h2>Instructor Payroll Breakdown</h2>
          <div style={{ display: "flex", gap: 8 }}>
            <select className="fg-select" style={{ width: 140 }} value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option value="today">Today</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
            </select>
            <button className="fg-btn" onClick={exportCsv} disabled={!report}>
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>

        {loading ? (
          <div className="fg-empty">Calculating payroll...</div>
        ) : !report || report.instructors.length === 0 ? (
          <div className="fg-empty">No instructor payroll records in this period.</div>
        ) : (
          <div className="fg-table-wrap">
            <table className="fg-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Instructor</th>
                  <th className="num">Rate / Hr</th>
                  <th className="num">Completed</th>
                  <th className="num">Excluded</th>
                  <th className="num">Actual Min</th>
                  <th className="num">Hours</th>
                  <th className="num">Earnings</th>
                </tr>
              </thead>
              <tbody>
                {report.instructors.map((row) => (
                  <tr key={row.instructorId}>
                    <td style={{ fontWeight: 700 }}>{row.instructorId}</td>
                    <td style={{ fontWeight: 600 }}>{row.instructorName}</td>
                    <td className="num">{formatINR(row.hourlyRatePaise)}</td>
                    <td className="num">{row.completedLessonCount}</td>
                    <td className="num" style={{ color: "var(--fg-muted)" }}>{row.excludedLessonCount}</td>
                    <td className="num">{row.totalActualMinutes}</td>
                    <td className="num">{row.totalHours}</td>
                    <td className="num" style={{ fontWeight: 700, color: "var(--fg-ok)" }}>{formatINR(row.earningsPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
