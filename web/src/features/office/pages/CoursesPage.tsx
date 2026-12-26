import React, { useEffect, useState } from "react";
import { Edit3, Plus } from "lucide-react";
import { officeApi } from "../api";
import type { Course } from "../types";
import { formatINR, formatLabel } from "../utils";
import { Modal } from "../components/Modal";

export function CoursesPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<Course | null>(null);
  const [creating, setCreating] = useState(false);

  const [form, setForm] = useState({
    code: "",
    name: "",
    description: "",
    vehicleType: "car",
    priceRupees: "5000",
    includedLessons: "10",
    durationMin: "45",
    simulatorCount: "0",
    extraPriceRupees: "450",
    isActive: true,
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setCourses(await officeApi.listCourses());
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openEdit = (c: Course) => {
    setEditing(c);
    setForm({
      code: c.code,
      name: c.name,
      description: c.description,
      vehicleType: c.vehicleType,
      priceRupees: String(c.pricePaise / 100),
      includedLessons: String(c.includedLessons),
      durationMin: String(c.durationMin),
      simulatorCount: String(c.simulatorCount),
      extraPriceRupees: String(c.extraPricePaise / 100),
      isActive: c.isActive,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        name: form.name,
        description: form.description,
        vehicleType: form.vehicleType,
        pricePaise: Math.round(Number(form.priceRupees) * 100),
        includedLessons: Number(form.includedLessons),
        durationMin: Number(form.durationMin),
        simulatorCount: Number(form.simulatorCount),
        extraPricePaise: Math.round(Number(form.extraPriceRupees) * 100),
        isActive: form.isActive,
      };
      if (editing) {
        await officeApi.updateCourse(editing.id, payload);
        setNotice(`Updated ${editing.code}. Existing enrollments retain their original price snapshot.`);
        setEditing(null);
      } else {
        await officeApi.createCourse({ code: form.code, ...payload });
        setNotice(`Created course ${form.code.toUpperCase()}.`);
        setCreating(false);
      }
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div>
      {error && <div className="fg-alert fg-alert-error">{error}</div>}
      {notice && <div className="fg-alert fg-alert-ok">{notice}</div>}

      <div className="fg-card-head">
        <h2 style={{ margin: 0 }}>Course Catalogue</h2>
        <button className="fg-btn fg-btn-primary" onClick={() => { setCreating(true); setEditing(null); }}>
          <Plus size={15} /> Add Course
        </button>
      </div>

      {loading ? (
        <div className="fg-card fg-empty">Loading courses...</div>
      ) : (
        <div className="fg-grid-2">
          {courses.map((c) => (
            <div className="fg-card" key={c.id} style={{ marginTop: 0 }}>
              <div className="fg-card-head">
                <div>
                  <span className="fg-badge fg-badge-accent" style={{ marginRight: 8 }}>{c.code}</span>
                  <strong style={{ fontSize: 16 }}>{c.name}</strong>
                </div>
                <button className="fg-btn fg-btn-sm" onClick={() => openEdit(c)}>
                  <Edit3 size={13} /> Edit
                </button>
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: "tabular-nums", marginBottom: 6 }}>
                {formatINR(c.pricePaise)}
                {c.isPayPerLesson && <span style={{ fontSize: 13, fontWeight: 500, color: "var(--fg-muted)" }}> / lesson</span>}
              </div>
              <p style={{ color: "var(--fg-muted)", marginTop: 0, fontSize: 13 }}>{c.description}</p>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                <span className="fg-badge fg-badge-muted">{formatLabel(c.vehicleType)}</span>
                <span className="fg-badge fg-badge-info">
                  {c.isPayPerLesson ? "Pay per lesson" : `${c.includedLessons} lessons`} × {c.durationMin} min
                </span>
                {c.simulatorCount > 0 && <span className="fg-badge fg-badge-muted">{c.simulatorCount} Simulators</span>}
                {c.includesHomePickup && <span className="fg-badge fg-badge-ok">Home Pickup</span>}
                {c.includesTheory && <span className="fg-badge fg-badge-ok">Theory</span>}
                {c.includesLicenceAssistance && <span className="fg-badge fg-badge-accent">Licence + RTO + Test Car</span>}
                {c.requiresExistingLicence && <span className="fg-badge fg-badge-warn">Existing DL Required</span>}
                <span className="fg-badge fg-badge-muted">Extra: {formatINR(c.extraPricePaise)}</span>
                {!c.isActive && <span className="fg-badge fg-badge-bad">Inactive</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {(editing || creating) && (
        <Modal title={editing ? `Edit Course — ${editing.code}` : "Create New Course"} onClose={() => { setEditing(null); setCreating(false); }}>
          <form onSubmit={handleSave}>
            <div className="fg-form-grid">
              {!editing && (
                <div className="fg-field">
                  <label>Course Code *</label>
                  <input className="fg-input" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g., CAR_WEEKEND" />
                </div>
              )}
              <div className="fg-field">
                <label>Course Name *</label>
                <input className="fg-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Vehicle Type</label>
                <select className="fg-select" value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}>
                  <option value="car">Car</option>
                  <option value="scooter">Scooter</option>
                </select>
              </div>
              <div className="fg-field">
                <label>Price (₹)</label>
                <input className="fg-input" type="number" min={0} required value={form.priceRupees} onChange={(e) => setForm({ ...form, priceRupees: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Included Lessons</label>
                <input className="fg-input" type="number" min={0} required value={form.includedLessons} onChange={(e) => setForm({ ...form, includedLessons: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Duration (min)</label>
                <input className="fg-input" type="number" min={15} max={180} required value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Simulator Sessions</label>
                <input className="fg-input" type="number" min={0} value={form.simulatorCount} onChange={(e) => setForm({ ...form, simulatorCount: e.target.value })} />
              </div>
              <div className="fg-field">
                <label>Extra Lesson Price (₹)</label>
                <input className="fg-input" type="number" min={0} value={form.extraPriceRupees} onChange={(e) => setForm({ ...form, extraPriceRupees: e.target.value })} />
              </div>
            </div>
            <div className="fg-field" style={{ marginTop: 12 }}>
              <label>Description</label>
              <textarea className="fg-textarea" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 12, fontSize: 13 }}>
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              Active (available for new enrollments)
            </label>
            <div className="fg-modal-foot">
              <button type="button" className="fg-btn" onClick={() => { setEditing(null); setCreating(false); }}>Cancel</button>
              <button type="submit" className="fg-btn fg-btn-primary">Save Course</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
