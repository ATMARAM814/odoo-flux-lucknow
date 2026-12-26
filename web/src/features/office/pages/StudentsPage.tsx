import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { apiRequest } from "../../../shared/api";
import { useAuth } from "../../../shared/auth";
import { useLiveSync } from "../../../shared/useLiveSync";
import { officeApi } from "../api";
import type { Learner } from "../types";
import { formatLabel } from "../utils";
import { StatusBadge } from "../components/StatusBadge";

interface AuthoritativeLicenceRow {
  learnerId: string;
  stage?: string;
  llStatus?: string;
  pdlStatus?: string;
  llNumber?: string | null;
  permanentLicenceNumber?: string | null;
  eligibilityState?: string;
}

function getLicenceBadge(row?: AuthoritativeLicenceRow, apiUnavailable = false): { label: string; cls: string } {
  if (apiUnavailable) {
    return { label: "Status Unavailable", cls: "fg-badge fg-badge-warn" };
  }
  if (!row) {
    return { label: "No Licence", cls: "fg-badge fg-badge-muted" };
  }
  if (row.stage === "permanent_licence_issued" || row.permanentLicenceNumber || row.pdlStatus === "Issued") {
    return { label: "DL Issued", cls: "fg-badge fg-badge-ok" };
  }
  if (row.stage === "driving_test_passed") {
    return { label: "DL Awaited", cls: "fg-badge fg-badge-info" };
  }
  if (row.stage === "driving_test_scheduled") {
    return { label: "Driving Test Scheduled", cls: "fg-badge fg-badge-info" };
  }
  if (row.stage === "eligible_for_test") {
    return { label: "Eligible for Driving Test", cls: "fg-badge fg-badge-info" };
  }
  if (row.eligibilityState === "expired" || row.llStatus === "Expired") {
    return { label: "LL Expired", cls: "fg-badge fg-badge-bad" };
  }
  if (
    row.stage === "ll_issued" ||
    row.stage === "waiting_period" ||
    row.llStatus === "Issued" ||
    row.llStatus === "Expiring Soon" ||
    row.llNumber
  ) {
    return { label: "LL Issued", cls: "fg-badge fg-badge-info" };
  }
  if (
    row.stage === "ll_application" ||
    row.stage === "ll_test_scheduled" ||
    row.stage === "documents_collected"
  ) {
    return { label: "Application Pending", cls: "fg-badge fg-badge-warn" };
  }
  return { label: "No Licence", cls: "fg-badge fg-badge-muted" };
}

export function StudentsPage({ onSelect }: { onSelect: (id: string) => void }) {
  const { user } = useAuth();
  const isParent = user?.role === "parent";
  const [learners, setLearners] = useState<Learner[]>([]);
  const [licenceMap, setLicenceMap] = useState<Map<string, AuthoritativeLicenceRow>>(new Map());
  const [licenceUnavailable, setLicenceUnavailable] = useState(false);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (query = q) => {
    setError(null);
    try {
      const [learnersRes, enrollmentsRes, licencesRes] = await Promise.allSettled([
        officeApi.listLearners(query.trim()),
        officeApi.listEnrollments(),
        apiRequest<AuthoritativeLicenceRow[]>("/support/licences"),
      ]);

      if (learnersRes.status === "rejected") {
        throw new Error(learnersRes.reason?.message || "Failed to load students.");
      }
      const allLearners = learnersRes.value;
      const enrollments = enrollmentsRes.status === "fulfilled" ? enrollmentsRes.value : [];
      const enrolledIds = new Set(enrollments.map((e) => e.learnerId));
      // Only show learners who are officially enrolled (leads/trials stay in Admissions & CRM)
      setLearners(allLearners.filter((l) => enrolledIds.has(l.id)));

      if (licencesRes.status === "fulfilled" && Array.isArray(licencesRes.value)) {
        const nextMap = new Map<string, AuthoritativeLicenceRow>();
        for (const row of licencesRes.value) {
          if (row.learnerId) nextMap.set(row.learnerId, row);
        }
        setLicenceMap(nextMap);
        setLicenceUnavailable(false);
      } else {
        setLicenceUnavailable(true);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    setLoading(true);
    load("");
  }, []);

  useLiveSync(
    () => {
      load(q);
    },
    { intervalMs: 30_000, matchPrefixes: ["/support/", "/office/"] }
  );

  return (
    <div className="fg-card">
      <div className="fg-card-head">
        <div>
          <h2 style={{ margin: 0 }}>{isParent ? "My Child's Profile & Documents" : "Student Directory"}</h2>
          <div style={{ fontSize: 12, color: "var(--fg-muted)", marginTop: 2 }}>
            {isParent
              ? "Read-only access to your linked child's details and documents."
              : "Showing enrolled students only — licence status synced live from Licence Management."}
          </div>
        </div>
        {!isParent && (
          <div className="fg-toolbar" style={{ marginBottom: 0 }}>
            <input
              className="fg-input"
              style={{ width: 250 }}
              placeholder="Search by ID, name, phone..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && load(q)}
            />
            <button className="fg-btn" onClick={() => load(q)}><Search size={14} /> Search</button>
          </div>
        )}
      </div>

      {error && <div className="fg-alert fg-alert-error">{error}</div>}

      {loading ? (
        <div className="fg-empty">Loading students...</div>
      ) : learners.length === 0 ? (
        <div className="fg-empty">No student records found for your access scope.</div>
      ) : (
        <div className="fg-table-wrap">
          <table className="fg-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Student</th>
                <th>Phone</th>
                <th>Preference</th>
                <th>LL / DL</th>
                <th>Documents</th>
                <th>Parent Linked</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {learners.map((l) => {
                const lic = getLicenceBadge(licenceMap.get(l.id), licenceUnavailable);
                return (
                  <tr key={l.id}>
                    <td style={{ fontWeight: 700 }}>{l.id}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{l.name}</div>
                      <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>{l.pickupLocation || l.address || "—"}</div>
                    </td>
                    <td>{l.phone}</td>
                    <td>{formatLabel(l.preferredVehicleType || "car")} · {l.preferredTime || "Any"}</td>
                    <td><span className={lic.cls}>{lic.label}</span></td>
                    <td><StatusBadge value={l.documentStatus} /></td>
                    <td>{l.linkedParentUserIds.length ? l.linkedParentUserIds.join(", ") : "—"}</td>
                    <td>
                      <button className="fg-btn fg-btn-sm" onClick={() => onSelect(l.id)}>
                        Open <ArrowRight size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
