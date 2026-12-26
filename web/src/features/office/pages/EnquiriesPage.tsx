import React, { useEffect, useState } from "react";
import { AlertTriangle, Calendar, CheckCircle2, Plus, Search, UserPlus } from "lucide-react";
import { officeApi } from "../api";
import type { Course, Enquiry } from "../types";
import { formatDate, formatINR, formatLabel } from "../utils";
import { Modal } from "../components/Modal";
import { StatusBadge } from "../components/StatusBadge";

interface Props {
  onOpenLearner: (learnerId: string) => void;
}

export function EnquiriesPage({ onOpenLearner }: Props) {
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [sort, setSort] = useState("newest");

  const [showCreate, setShowCreate] = useState(false);
  const [convertTarget, setConvertTarget] = useState<Enquiry | null>(null);
  const [trialTarget, setTrialTarget] = useState<Enquiry | null>(null);

  const [form, setForm] = useState({
    source: "call",
    studentName: "",
    age: "",
    phone: "",
    email: "",
    address: "",
    preferredVehicleType: "car",
    hasLl: false,
    preferredLessonTime: "07:00 AM",
    pickupLocation: "",
    instructorPreference: "any",
    trialRequired: false,
    followUpDate: "",
    notes: "",
  });

  const [convForm, setConvForm] = useState({
    courseCode: "CAR_PLUS",
    paymentPlan: "half_split",
    existingLicenceConfirmed: false,
    govtFeeRupees: "0",
  });

  const [trialForm, setTrialForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    time: "09:00",
    vehicleId: "V02",
    instructorId: "I02",
    notes: "",
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { sort };
      if (q.trim()) params.q = q.trim();
      if (stageFilter) params.stage = stageFilter;
      if (sourceFilter) params.source = sourceFilter;
      const [enqData, courseData] = await Promise.all([
        officeApi.listEnquiries(params),
        officeApi.listCourses(),
      ]);
      setEnquiries(enqData);
      setCourses(courseData.filter((c) => c.isActive));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [stageFilter, sourceFilter, sort]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await officeApi.createEnquiry({
        ...form,
        age: form.age ? Number(form.age) : null,
        followUpDate: form.followUpDate || null,
      });
      setShowCreate(false);
      setForm({
        source: "call",
        studentName: "",
        age: "",
        phone: "",
        email: "",
        address: "",
        preferredVehicleType: "car",
        hasLl: false,
        preferredLessonTime: "07:00 AM",
        pickupLocation: "",
        instructorPreference: "any",
        trialRequired: false,
        followUpDate: "",
        notes: "",
      });
      setNotice(
        created.duplicatePhoneWarning
          ? `Created enquiry ${created.id} (Learner ${created.learnerId}). Warning: mobile matches existing learner(s) ${created.matchingLearnerIds.join(", ")}.`
          : `Created enquiry ${created.id} with learner ID ${created.learnerId}.`
      );
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleStageChange = async (enq: Enquiry, stage: string) => {
    try {
      await officeApi.updateEnquiry(enq.id, { stage });
      setNotice(`Moved ${enq.studentName} to ${formatLabel(stage)}.`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRequestTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trialTarget) return;
    try {
      const start = `${trialForm.date}T${trialForm.time}:00+05:30`;
      const [hh, mm] = trialForm.time.split(":").map(Number);
      const endDate = new Date(2026, 0, 1, hh, mm + 45);
      const endTime = `${String(endDate.getHours()).padStart(2, "0")}:${String(endDate.getMinutes()).padStart(2, "0")}`;
      const end = `${trialForm.date}T${endTime}:00+05:30`;
      const res = await officeApi.requestTrial(trialTarget.id, {
        start,
        end,
        vehicleId: trialForm.vehicleId,
        instructorId: trialForm.instructorId,
        notes: trialForm.notes,
      });
      setTrialTarget(null);
      setNotice(`Trial requested! Booking ref: ${res.booking.id}`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertTarget) return;
    try {
      const enr = await officeApi.convertEnquiry(convertTarget.id, {
        courseCode: convForm.courseCode,
        paymentPlan: convForm.paymentPlan,
        existingLicenceConfirmed: convForm.existingLicenceConfirmed,
        govtFeePaise: Math.round(Number(convForm.govtFeeRupees || 0) * 100),
        createInvoice: true,
      });
      setConvertTarget(null);
      setNotice(`Converted to enrollment ${enr.id} (${enr.courseCode}) for learner ${enr.learnerId}. Invoice created.`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const stages = ["new", "contacted", "trial_requested", "trial_completed", "converted", "closed"];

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
          <div className="fg-kpi-label">Total Enquiries</div>
          <div className="fg-kpi-val">{enquiries.length}</div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Pending Follow-up</div>
          <div className="fg-kpi-val">{enquiries.filter((e) => ["new", "contacted"].includes(e.stage)).length}</div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Trial Pipeline</div>
          <div className="fg-kpi-val">{enquiries.filter((e) => e.stage.startsWith("trial")).length}</div>
        </div>
        <div className="fg-kpi">
          <div className="fg-kpi-label">Converted</div>
          <div className="fg-kpi-val" style={{ color: "var(--fg-ok)" }}>
            {enquiries.filter((e) => e.stage === "converted").length}
          </div>
        </div>
      </div>

      <div className="fg-card">
        <div className="fg-card-head">
          <h2>Enquiry & CRM Pipeline</h2>
          <button className="fg-btn fg-btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={15} /> New Enquiry
          </button>
        </div>

        <div className="fg-toolbar">
          <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 320 }}>
            <input
              className="fg-input"
              placeholder="Search name, phone, ID..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && load()}
            />
          </div>
          <button className="fg-btn" onClick={load}><Search size={14} /> Search</button>
          <select className="fg-select" style={{ width: 165 }} value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
            <option value="">All stages</option>
            {stages.map((s) => <option key={s} value={s}>{formatLabel(s)}</option>)}
          </select>
          <select className="fg-select" style={{ width: 145 }} value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
            <option value="">All sources</option>
            <option value="call">Phone Call</option>
            <option value="walk_in">Walk-in</option>
            <option value="whatsapp">WhatsApp</option>
          </select>
          <select className="fg-select" style={{ width: 145 }} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">Newest first</option>
            <option value="followUp">By follow-up</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>

        {loading ? (
          <div className="fg-empty">Loading enquiries...</div>
        ) : enquiries.length === 0 ? (
          <div className="fg-empty">No enquiries match your filter.</div>
        ) : (
          <div className="fg-table-wrap">
            <table className="fg-table">
              <thead>
                <tr>
                  <th>Enquiry / Learner</th>
                  <th>Contact</th>
                  <th>Source</th>
                  <th>Preference</th>
                  <th>Stage</th>
                  <th>Follow-up</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {enquiries.map((enq) => (
                  <tr key={enq.id}>
                    <td>
                      <div style={{ fontWeight: 650 }}>
                        {enq.studentName}
                        {enq.duplicatePhoneWarning && (
                          <span title={`Matches phone of: ${enq.matchingLearnerIds.join(", ")}`} style={{ marginLeft: 6, color: "var(--fg-warn)" }}>
                            <AlertTriangle size={14} style={{ verticalAlign: "text-bottom" }} />
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>
                        {enq.id} ·{" "}
                        {enq.learnerId ? (
                          <button
                            style={{ background: "none", border: "none", padding: 0, color: "var(--fg-info)", cursor: "pointer", fontWeight: 600 }}
                            onClick={() => onOpenLearner(enq.learnerId!)}
                          >
                            {enq.learnerId}
                          </button>
                        ) : "Unlinked"}
                      </div>
                    </td>
                    <td>
                      <div>{enq.phone}</div>
                      <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>{enq.pickupLocation || enq.email || "—"}</div>
                    </td>
                    <td><span className="fg-badge fg-badge-muted">{formatLabel(enq.source)}</span></td>
                    <td>
                      <div>{formatLabel(enq.preferredVehicleType)} · {enq.preferredLessonTime || "Flexible"}</div>
                      <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>
                        {enq.hasLl ? "Has LL" : "No LL"} · Inst: {enq.instructorPreference || "Any"}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                        <StatusBadge value={enq.stage} />
                        {enq.trialBookingId && (
                          <span style={{ fontSize: 11, color: "var(--fg-muted)" }}>Trial: {enq.trialBookingId}</span>
                        )}
                      </div>
                    </td>
                    <td>{formatDate(enq.followUpDate)}</td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {enq.stage !== "converted" && enq.stage !== "closed" && (
                          <>
                            <button className="fg-btn fg-btn-sm" onClick={() => setTrialTarget(enq)}>
                              <Calendar size={13} /> Trial
                            </button>
                            <button className="fg-btn fg-btn-primary fg-btn-sm" onClick={() => setConvertTarget(enq)}>
                              <UserPlus size={13} /> Enroll
                            </button>
                            {enq.stage === "new" && (
                              <button className="fg-btn fg-btn-sm" onClick={() => handleStageChange(enq, "contacted")}>
                                Contacted
                              </button>
                            )}
                          </>
                        )}
                        {enq.stage === "converted" && enq.learnerId && (
                          <button className="fg-btn fg-btn-sm" onClick={() => onOpenLearner(enq.learnerId!)}>
                            <CheckCircle2 size={13} /> View Student
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && (
        <Modal title="New Student Enquiry" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreate}>
            <div className="fg-form-grid">
              <div className="fg-field">
                <label>Student Name *</label>
                <input className="fg-input" required value={form.studentName} onChange={(e) => setForm({ ...form, studentName: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Phone Number *</label>
                <input className="fg-input" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Source</label>
                <select className="fg-select" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                  <option value="call">Phone Call</option>
                  <option value="walk_in">Walk-in</option>
                  <option value="whatsapp">WhatsApp</option>
                </select>
              </div>
              <div className="fg-field">
                <label>Age</label>
                <input className="fg-input" type="number" min={16} max={95} value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Preferred Vehicle</label>
                <select className="fg-select" value={form.preferredVehicleType} onChange={(e) => setForm({ ...form, preferredVehicleType: e.target.value })}>
                  <option value="car">Car (Dual-Control)</option>
                  <option value="scooter">Scooter (Two-Wheeler)</option>
                </select>
              </div>
              <div className="fg-field">
                <label>Preferred Time</label>
                <input className="fg-input" value={form.preferredLessonTime} onChange={(e) => setForm({ ...form, preferredLessonTime: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Home Pickup Location</label>
                <input className="fg-input" value={form.pickupLocation} onChange={(e) => setForm({ ...form, pickupLocation: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Instructor Preference</label>
                <select className="fg-select" value={form.instructorPreference} onChange={(e) => setForm({ ...form, instructorPreference: e.target.value })}>
                  <option value="any">Any</option>
                  <option value="woman">Woman Instructor</option>
                  <option value="I02">Vikram (I02)</option>
                  <option value="I03">Sneha (I03)</option>
                </select>
              </div>
              <div className="fg-field">
                <label>Follow-up Date</label>
                <input className="fg-input" type="date" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Email</label>
                <input className="fg-input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 20, marginTop: 14 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                <input type="checkbox" checked={form.hasLl} onChange={(e) => setForm({ ...form, hasLl: e.target.checked })} />
                Already has Learner's Licence (LL)
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                <input type="checkbox" checked={form.trialRequired} onChange={(e) => setForm({ ...form, trialRequired: e.target.checked })} />
                Trial Lesson Requested
              </label>
            </div>
            <div className="fg-field" style={{ marginTop: 12 }}>
              <label>Notes</label>
              <textarea className="fg-textarea" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <div className="fg-modal-foot">
              <button type="button" className="fg-btn" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary">Save Enquiry</button>
            </div>
          </form>
        </Modal>
      )}

      {trialTarget && (
        <Modal title={`Request Trial Lesson — ${trialTarget.studentName}`} onClose={() => setTrialTarget(null)} maxWidth={480}>
          <form onSubmit={handleRequestTrial}>
            <div className="fg-form-grid">
              <div className="fg-field">
                <label>Date</label>
                <input className="fg-input" type="date" required value={trialForm.date} onChange={(e) => setTrialForm({ ...trialForm, date: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Start Time</label>
                <input className="fg-input" type="time" required value={trialForm.time} onChange={(e) => setTrialForm({ ...trialForm, time: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Vehicle ID</label>
                <input className="fg-input" value={trialForm.vehicleId} onChange={(e) => setTrialForm({ ...trialForm, vehicleId: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Instructor ID</label>
                <input className="fg-input" value={trialForm.instructorId} onChange={(e) => setTrialForm({ ...trialForm, instructorId: e.target.value })} />
              </div>
            </div>
            <div className="fg-field" style={{ marginTop: 12 }}>
              <label>Trial Notes</label>
              <textarea className="fg-textarea" rows={2} value={trialForm.notes} onChange={(e) => setTrialForm({ ...trialForm, notes: e.target.value })} />
            </div>
            <div className="fg-modal-foot">
              <button type="button" className="fg-btn" onClick={() => setTrialTarget(null)}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary">Send to Scheduler</button>
            </div>
          </form>
        </Modal>
      )}

      {convertTarget && (
        <Modal title={`Convert Enquiry to Enrollment — ${convertTarget.studentName}`} onClose={() => setConvertTarget(null)} maxWidth={500}>
          <form onSubmit={handleConvert}>
            <p style={{ marginTop: 0, color: "var(--fg-muted)", fontSize: 13 }}>
              Reuses learner profile <strong>{convertTarget.learnerId || "new ID"}</strong> and preserves enquiry date & trial notes without re-entry.
            </p>
            <div className="fg-form-grid">
              <div className="fg-field">
                <label>Course</label>
                <select className="fg-select" value={convForm.courseCode} onChange={(e) => setConvForm({ ...convForm, courseCode: e.target.value })}>
                  {courses.map((c) => (
                    <option key={c.code} value={c.code}>{c.name} ({formatINR(c.pricePaise)})</option>
                  ))}
                </select>
              </div>
              <div className="fg-field">
                <label>Payment Plan</label>
                <select className="fg-select" value={convForm.paymentPlan} onChange={(e) => setConvForm({ ...convForm, paymentPlan: e.target.value })}>
                  <option value="half_split">Half on Joining / Rest Before Test</option>
                  <option value="full">Full Payment</option>
                  <option value="installments">Installments</option>
                </select>
              </div>
              <div className="fg-field">
                <label>Govt RTO Fee (₹, optional)</label>
                <input className="fg-input" type="number" min={0} value={convForm.govtFeeRupees} onChange={(e) => setConvForm({ ...convForm, govtFeeRupees: e.target.value })} />
              </div>
            </div>
            {convForm.courseCode === "REFRESH" && (
              <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 12, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={convForm.existingLicenceConfirmed}
                  onChange={(e) => setConvForm({ ...convForm, existingLicenceConfirmed: e.target.checked })}
                />
                Confirm student holds a valid existing driving licence
              </label>
            )}
            <div className="fg-modal-foot">
              <button type="button" className="fg-btn" onClick={() => setConvertTarget(null)}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary">Convert & Generate Invoice</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
