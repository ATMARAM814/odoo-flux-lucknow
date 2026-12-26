import React, { useEffect, useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { useAuth } from "../../../shared/auth";
import { officeApi } from "../api";
import type { Learner } from "../types";
import { formatLabel } from "../utils";
import { StatusBadge } from "../components/StatusBadge";

export function StudentsPage({ onSelect }: { onSelect: (id: string) => void }) {
  const { user } = useAuth();
  const isParent = user?.role === "parent";
  const [learners, setLearners] = useState<Learner[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (query = q) => {
    setLoading(true);
    setError(null);
    try {
      const [allLearners, enrollments] = await Promise.all([
        officeApi.listLearners(query.trim()),
        officeApi.listEnrollments().catch(() => []),
      ]);
      const enrolledIds = new Set(enrollments.map((e) => e.learnerId));
      // Only show learners who are officially enrolled (leads/trials stay in Enquiries & CRM)
      setLearners(allLearners.filter((l) => enrolledIds.has(l.id)));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load("");
  }, []);

  return (
    <div className="fg-card">
      <div className="fg-card-head">
        <div>
          <h2 style={{ margin: 0 }}>{isParent ? "My Child's Profile & Documents" : "Student Directory"}</h2>
          <div style={{ fontSize: 12, color: "var(--fg-muted)", marginTop: 2 }}>
            {isParent
              ? "Read-only access to your linked child's details and documents."
              : "Showing enrolled students only — leads & trials stay in Enquiries & CRM until enrolled."}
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
              {learners.map((l) => (
                <tr key={l.id}>
                  <td style={{ fontWeight: 700 }}>{l.id}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{l.name}</div>
                    <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>{l.pickupLocation || l.address || "—"}</div>
                  </td>
                  <td>{l.phone}</td>
                  <td>{formatLabel(l.preferredVehicleType || "car")} · {l.preferredTime || "Any"}</td>
                  <td>
                    {l.hasDl ? (
                      <span className="fg-badge fg-badge-ok">DL Holder</span>
                    ) : l.hasLl ? (
                      <span className="fg-badge fg-badge-info">LL Issued</span>
                    ) : (
                      <span className="fg-badge fg-badge-muted">No Licence</span>
                    )}
                  </td>
                  <td><StatusBadge value={l.documentStatus} /></td>
                  <td>{l.linkedParentUserIds.length ? l.linkedParentUserIds.join(", ") : "—"}</td>
                  <td>
                    <button className="fg-btn fg-btn-sm" onClick={() => onSelect(l.id)}>
                      Open <ArrowRight size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
