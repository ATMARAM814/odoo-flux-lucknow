import React, { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { officeApi } from "../api";
import type { Course, Enrollment, Learner } from "../types";
import { formatDate, formatINR, formatLabel } from "../utils";
import { Modal } from "../components/Modal";
import { StatusBadge } from "../components/StatusBadge";

export function EnrollmentsPage({ onOpenLearner }: { onOpenLearner: (id: string) => void }) {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [learners, setLearners] = useState<Learner[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [form, setForm] = useState({
    learnerId: "",
    courseCode: "CAR_PLUS",
    paymentPlan: "half_split",
    existingLicenceConfirmed: false,
    govtFeeRupees: "0",
    notes: "",
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [eData, lData, cData] = await Promise.all([
        officeApi.listEnrollments(),
        officeApi.listLearners(),
        officeApi.listCourses(),
      ]);
      setEnrollments(eData);
      setLearners(lData);
      setCourses(cData.filter((c) => c.isActive));
      if (!form.learnerId && lData.length) {
        setForm((f) => ({ ...f, learnerId: lData[0].id }));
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const enr = await officeApi.createEnrollment({
        learnerId: form.learnerId,
        courseCode: form.courseCode,
        paymentPlan: form.paymentPlan,
        existingLicenceConfirmed: form.existingLicenceConfirmed,
        govtFeePaise: Math.round(Number(form.govtFeeRupees || 0) * 100),
        createInvoice: true,
        notes: form.notes || null,
      });
      const matchedName = learners.find((l) => l.id === enr.learnerId)?.name || enr.learnerId;
      setShowCreate(false);
      setNotice(`Enrolled ${matchedName} (${enr.learnerId}) into ${enr.courseName} (${enr.id}). Course terms snapshotted.`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div>
      {error && <div className="fg-alert fg-alert-error">{error}</div>}
      {notice && <div className="fg-alert fg-alert-ok">{notice}</div>}

      <div className="fg-card">
        <div className="fg-card-head">
          <h2>Course Enrollments</h2>
          <button className="fg-btn fg-btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={15} /> New Enrollment
          </button>
        </div>

        {loading ? (
          <div className="fg-empty">Loading enrollments...</div>
        ) : (
          <div className="fg-table-wrap">
            <table className="fg-table">
              <thead>
                <tr>
                  <th>Enrollment ID</th>
                  <th>Learner</th>
                  <th>Course Snapshot</th>
                  <th>Entitlement</th>
                  <th>Payment Plan</th>
                  <th className="num">Price</th>
                  <th>Status</th>
                  <th>Enrolled On</th>
                </tr>
              </thead>
              <tbody>
                {enrollments.map((e) => {
                  const learnerName = learners.find((l) => l.id === e.learnerId)?.name;
                  return (
                    <tr key={e.id}>
                      <td style={{ fontWeight: 700 }}>{e.id}</td>
                      <td>
                        <button
                          style={{ background: "none", border: "none", padding: 0, color: "var(--fg-accent)", cursor: "pointer", fontWeight: 650, textAlign: "left" }}
                          onClick={() => onOpenLearner(e.learnerId)}
                        >
                          {learnerName || e.learnerId}
                        </button>
                        {learnerName && (
                          <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>{e.learnerId}</div>
                        )}
                      </td>
                      <td>{e.courseName} ({e.courseCode})</td>
                      <td>{e.includedLessons > 0 ? `${e.includedLessons} × ${e.durationMin} min` : `Pay/lesson (${e.durationMin} min)`}</td>
                      <td>{formatLabel(e.paymentPlan)}</td>
                      <td className="num" style={{ fontWeight: 650 }}>{formatINR(e.pricePaise)}</td>
                      <td><StatusBadge value={e.status} /></td>
                      <td>{formatDate(e.enrolledOn)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && (
        <Modal title="Create New Enrollment" onClose={() => setShowCreate(false)} maxWidth={500}>
          <form onSubmit={handleCreate}>
            <div className="fg-form-grid">
              <div className="fg-field">
                <label>Learner</label>
                <select className="fg-select" value={form.learnerId} onChange={(e) => setForm({ ...form, learnerId: e.target.value })}>
                  {learners.map((l) => <option key={l.id} value={l.id}>{l.id} — {l.name}</option>)}
                </select>
              </div>
              <div className="fg-field">
                <label>Course</label>
                <select className="fg-select" value={form.courseCode} onChange={(e) => setForm({ ...form, courseCode: e.target.value })}>
                  {courses.map((c) => <option key={c.code} value={c.code}>{c.name} ({formatINR(c.pricePaise)})</option>)}
                </select>
              </div>
              <div className="fg-field">
                <label>Payment Plan</label>
                <select className="fg-select" value={form.paymentPlan} onChange={(e) => setForm({ ...form, paymentPlan: e.target.value })}>
                  <option value="half_split">Half Split</option>
                  <option value="full">Full Payment</option>
                  <option value="installments">Installments</option>
                </select>
              </div>
              <div className="fg-field">
                <label>Govt RTO Fee (₹, optional)</label>
                <input className="fg-input" type="number" min={0} value={form.govtFeeRupees} onChange={(e) => setForm({ ...form, govtFeeRupees: e.target.value })} />
              </div>
            </div>
            {form.courseCode === "REFRESH" && (
              <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 12, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={form.existingLicenceConfirmed}
                  onChange={(e) => setForm({ ...form, existingLicenceConfirmed: e.target.checked })}
                />
                Existing driving licence confirmed
              </label>
            )}
            <div className="fg-modal-foot">
              <button type="button" className="fg-btn" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary">Create Enrollment</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
