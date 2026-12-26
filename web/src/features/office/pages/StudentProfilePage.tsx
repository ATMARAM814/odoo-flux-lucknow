import React, { useEffect, useState } from "react";
import { ArrowLeft, Check, FileUp, ShieldCheck, UserCheck } from "lucide-react";
import { officeApi } from "../api";
import type { LearnerOverview } from "../types";
import { formatDate, formatINR, formatLabel } from "../utils";
import { SignaturePad } from "../components/SignaturePad";
import { StatusBadge } from "../components/StatusBadge";

interface Props {
  learnerId: string;
  onBack: () => void;
  onOpenBilling: () => void;
}

export function StudentProfilePage({ learnerId, onBack, onOpenBilling }: Props) {
  const [data, setData] = useState<LearnerOverview | null>(null);
  const [tab, setTab] = useState<"profile" | "documents" | "enrollment" | "lessons" | "learning" | "account" | "activity">("profile");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [docType, setDocType] = useState("id_proof");
  const [docTitle, setDocTitle] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [parentUserId, setParentUserId] = useState("");
  const [parentName, setParentName] = useState("");
  const [parentPhone, setParentPhone] = useState("");
  const [showParentSuggestions, setShowParentSuggestions] = useState(false);
  const [knownParents, setKnownParents] = useState<{ userId: string; name: string; phone?: string | null }[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [overview, allLinks, demoUsers] = await Promise.all([
        officeApi.getLearnerOverview(learnerId),
        officeApi.listParentLinks().catch(() => []),
        officeApi.getDemoUsers().catch(() => []),
      ]);
      setData(overview);

      // Build searchable parent directory from demo parent accounts + existing linked parents
      const map = new Map<string, { userId: string; name: string; phone?: string | null }>();
      for (const u of demoUsers) {
        if (u.role === "parent") {
          map.set(u.userId, { userId: u.userId, name: u.displayName || u.userId });
        }
      }
      for (const pl of allLinks) {
        const existing = map.get(pl.parentUserId);
        map.set(pl.parentUserId, {
          userId: pl.parentUserId,
          name: pl.parentName || existing?.name || pl.parentUserId,
          phone: pl.parentPhone || existing?.phone || null,
        });
      }
      setKnownParents(Array.from(map.values()));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [learnerId]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) return;
    setError(null);
    try {
      await officeApi.uploadDocument(learnerId, docType, docTitle || docFile.name, docFile);
      setDocTitle("");
      setDocFile(null);
      setNotice("Document uploaded securely.");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleVerify = async (docId: string, status: "verified" | "rejected") => {
    try {
      await officeApi.verifyDocument(docId, status);
      setNotice(`Document marked ${status}.`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveSignature = async (dataUrl: string) => {
    await officeApi.saveSignature(learnerId, dataUrl, data?.learner.name);
    setNotice("Digital enrollment signature saved.");
    load();
  };

  const handleLinkParent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await officeApi.createParentLink({
        parentUserId: parentUserId.trim(),
        learnerId,
        parentName: parentName.trim(),
        parentPhone: parentPhone.trim() || null,
        relationshipLabel: "Guardian",
        verified: true,
      });
      setParentName("");
      setParentPhone("");
      setNotice(`Linked parent account ${parentUserId} to ${learnerId}.`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (loading) return <div className="fg-card fg-empty">Loading student profile...</div>;
  if (error && !data) {
    return (
      <div>
        <button className="fg-btn fg-btn-sm" onClick={onBack} style={{ marginBottom: 14 }}>
          <ArrowLeft size={14} /> Back to Students
        </button>
        <div className="fg-alert fg-alert-error">{error}</div>
      </div>
    );
  }
  if (!data) return null;

  const { learner, enrollments, documents, invoices, enquiries, lessons, learningSummary, parentLinks, peerErrors } = data;
  const totalDue = invoices.reduce((acc, i) => acc + i.duePaise, 0);

  return (
    <div>
      <button className="fg-btn fg-btn-sm" onClick={onBack} style={{ marginBottom: 14 }}>
        <ArrowLeft size={14} /> Back to Students
      </button>

      {error && <div className="fg-alert fg-alert-error">{error}</div>}
      {notice && <div className="fg-alert fg-alert-ok">{notice}</div>}
      {Object.keys(peerErrors).length > 0 && (
        <div className="fg-alert fg-alert-warn">
          Peer data unavailable: {Object.entries(peerErrors).map(([k, v]) => `${k}: ${v}`).join(" | ")}
        </div>
      )}

      <div className="fg-card">
        <div className="fg-card-head" style={{ marginBottom: 8 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <h2 style={{ fontSize: 20, margin: 0 }}>{learner.name}</h2>
              <span className="fg-badge fg-badge-muted">{learner.id}</span>
              <StatusBadge value={learner.documentStatus} />
            </div>
            <div style={{ fontSize: 13, color: "var(--fg-muted)", marginTop: 4 }}>
              {learner.phone} · {learner.email || "No email"} · Pickup: {learner.pickupLocation || "—"}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>Pending Balance</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: totalDue > 0 ? "var(--fg-bad)" : "var(--fg-ok)", fontVariantNumeric: "tabular-nums" }}>
              {formatINR(totalDue)}
            </div>
          </div>
        </div>

        <div className="fg-tabs">
          {[
            ["profile", "Profile & Parent"],
            ["documents", "Documents & Signature"],
            ["enrollment", "Enrollments"],
            ["lessons", "Lesson History"],
            ["learning", "Progress & Licence"],
            ["account", "Account"],
            ["activity", "Activity"],
          ].map(([key, label]) => (
            <button key={key} className={`fg-tab ${tab === key ? "active" : ""}`} onClick={() => setTab(key as any)}>
              {label}
            </button>
          ))}
        </div>

        {tab === "profile" && (
          <div className="fg-grid-2">
            <div>
              <h3 style={{ marginTop: 0, fontSize: 14.5 }}>Student Information</h3>
              <table className="fg-table">
                <tbody>
                  <tr><th style={{ width: 160 }}>Full Name</th><td>{learner.name}</td></tr>
                  <tr><th>Age</th><td>{learner.age ?? "—"}</td></tr>
                  <tr><th>Phone</th><td>{learner.phone}</td></tr>
                  <tr><th>Email</th><td>{learner.email || "—"}</td></tr>
                  <tr><th>Address</th><td>{learner.address || "—"}</td></tr>
                  <tr><th>Pickup Location</th><td>{learner.pickupLocation || "—"}</td></tr>
                  <tr><th>Vehicle Pref.</th><td>{formatLabel(learner.preferredVehicleType || "car")}</td></tr>
                  <tr><th>Preferred Time</th><td>{learner.preferredTime || "—"}</td></tr>
                  <tr><th>Instructor Pref.</th><td>{learner.instructorPreference || "Any"}</td></tr>
                  <tr><th>Existing LL</th><td>{learner.hasLl ? `Yes (${learner.llNumber || "recorded"})` : "No"}</td></tr>
                  <tr><th>Existing DL</th><td>{learner.hasDl ? `Yes (${learner.dlNumber || "recorded"})` : "No"}</td></tr>
                </tbody>
              </table>
            </div>

            <div>
              <h3 style={{ marginTop: 0, fontSize: 14.5 }}>Linked Parent / Guardian Accounts</h3>
              {parentLinks.length === 0 ? (
                <p style={{ color: "var(--fg-muted)", fontSize: 13 }}>No parent accounts linked yet.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
                  {parentLinks.map((pl) => (
                    <div key={pl.id} style={{ border: "1px solid var(--fg-border)", borderRadius: 9, padding: 10 }}>
                      <div style={{ fontWeight: 650 }}><UserCheck size={14} style={{ verticalAlign: "text-bottom", marginRight: 5 }} />{pl.parentName || pl.parentUserId}</div>
                      <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>
                        User ID: {pl.parentUserId} · {pl.relationshipLabel} · {pl.parentPhone || "—"} · {pl.verified ? "Verified" : "Unverified"}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleLinkParent} style={{ borderTop: "1px solid var(--fg-border)", paddingTop: 12 }}>
                <div style={{ fontSize: 12.5, fontWeight: 650, marginBottom: 8 }}>Link Parent Account</div>
                <div className="fg-form-grid">
                  <div className="fg-field" style={{ position: "relative" }}>
                    <label>Parent User ID (search or type new)</label>
                    <input
                      className="fg-input"
                      required
                      placeholder="Search P01, Rajesh, phone..."
                      value={parentUserId}
                      onFocus={() => setShowParentSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowParentSuggestions(false), 150)}
                      onChange={(e) => {
                        setParentUserId(e.target.value);
                        setShowParentSuggestions(true);
                      }}
                    />
                    {showParentSuggestions && (() => {
                      const q = parentUserId.trim().toLowerCase();
                      const matches = knownParents.filter(
                        (p) =>
                          !q ||
                          p.userId.toLowerCase().includes(q) ||
                          p.name.toLowerCase().includes(q) ||
                          (p.phone || "").toLowerCase().includes(q)
                      );
                      if (matches.length === 0) return null;
                      return (
                        <div
                          style={{
                            position: "absolute",
                            top: "100%",
                            left: 0,
                            right: 0,
                            zIndex: 30,
                            marginTop: 4,
                            background: "#fff",
                            border: "1px solid #cbd5e1",
                            borderRadius: 9,
                            boxShadow: "0 10px 25px rgba(15, 27, 48, 0.12)",
                            maxHeight: 190,
                            overflowY: "auto",
                          }}
                        >
                          {matches.map((p) => (
                            <button
                              key={p.userId}
                              type="button"
                              onMouseDown={() => {
                                setParentUserId(p.userId);
                                setParentName(p.name.replace(/\s*\(Parent.*\)$/i, ""));
                                setParentPhone(p.phone || "");
                                setShowParentSuggestions(false);
                              }}
                              style={{
                                display: "block",
                                width: "100%",
                                textAlign: "left",
                                padding: "8px 11px",
                                border: "none",
                                borderBottom: "1px solid #f1f5f9",
                                background: "transparent",
                                cursor: "pointer",
                              }}
                            >
                              <div style={{ fontWeight: 650, fontSize: 13, color: "#0f1b30" }}>
                                {p.name} <span style={{ color: "var(--fg-accent)", fontWeight: 700 }}>({p.userId})</span>
                              </div>
                              {p.phone && (
                                <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>{p.phone}</div>
                              )}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                  <div className="fg-field">
                    <label>Parent Name</label>
                    <input className="fg-input" placeholder="e.g., Rajesh Sharma" value={parentName} onChange={(e) => setParentName(e.target.value)} />
                  </div>
                  <div className="fg-field">
                    <label>Parent Phone (optional)</label>
                    <input className="fg-input" placeholder="e.g., 9822011000" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} />
                  </div>
                </div>
                <button className="fg-btn fg-btn-primary fg-btn-sm" style={{ marginTop: 10 }} type="submit">
                  Link Parent
                </button>
              </form>
            </div>
          </div>
        )}

        {false && tab === "documents" && (
          <div>
            <div className="fg-grid-2" style={{ marginBottom: 20 }}>
              <form onSubmit={handleUpload} style={{ border: "1px solid var(--fg-border)", borderRadius: 10, padding: 14 }}>
                <h3 style={{ marginTop: 0, fontSize: 14.5 }}><FileUp size={15} style={{ verticalAlign: "text-bottom", marginRight: 6 }} />Upload Synthetic Document</h3>
                <div className="fg-form-grid">
                  <div className="fg-field">
                    <label>Document Type</label>
                    <select className="fg-select" value={docType} onChange={(e) => setDocType(e.target.value)}>
                      <option value="id_proof">Identity Proof</option>
                      <option value="address_proof">Address Proof</option>
                      <option value="photo">Student Photograph</option>
                      <option value="existing_ll">Existing Learner's Licence</option>
                      <option value="existing_dl">Existing Driving Licence</option>
                      <option value="enrollment_form">Enrollment Form</option>
                    </select>
                  </div>
                  <div className="fg-field">
                    <label>Title</label>
                    <input className="fg-input" placeholder="e.g., Synthetic Aadhaar" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} />
                  </div>
                </div>
                <div className="fg-field" style={{ marginTop: 10 }}>
                  <label>File (PNG, JPG, WebP, PDF — max 5 MB)</label>
                  <input className="fg-input" type="file" accept=".png,.jpg,.jpeg,.webp,.pdf" onChange={(e) => setDocFile(e.target.files?.[0] || null)} required />
                </div>
                <button className="fg-btn fg-btn-primary fg-btn-sm" style={{ marginTop: 10 }} type="submit" disabled={!docFile}>
                  Upload Document
                </button>
              </form>

              <div style={{ border: "1px solid var(--fg-border)", borderRadius: 10, padding: 14 }}>
                <h3 style={{ marginTop: 0, fontSize: 14.5 }}>Digital Enrollment Signature</h3>
                <p style={{ marginTop: 0, fontSize: 12.5, color: "var(--fg-muted)" }}>
                  Sign below using mouse or finger on mobile. Saved permanently with timestamp.
                </p>
                <SignaturePad onSave={handleSaveSignature} />
              </div>
            </div>

            <div className="fg-table-wrap">
              <table className="fg-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Preview / File</th>
                    <th>Verified By</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {documents.length === 0 ? (
                    <tr><td colSpan={6} className="fg-empty">No documents uploaded yet.</td></tr>
                  ) : documents.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{d.title}</div>
                        <div style={{ fontSize: 11.5, color: "var(--fg-muted)" }}>{d.id} · {d.fileName || "—"}</div>
                      </td>
                      <td>{formatLabel(d.docType)}</td>
                      <td><StatusBadge value={d.status} /></td>
                      <td>
                        {d.signatureDataUrl ? (
                          <img src={d.signatureDataUrl} alt="Enrollment Signature" style={{ height: 36, border: "1px solid #e5e7eb", borderRadius: 4, background: "#fff" }} />
                        ) : d.hasFile ? (
                          <button
                            className="fg-btn fg-btn-sm"
                            type="button"
                            onClick={async () => {
                              try {
                                await officeApi.downloadDocumentFile(d.id, d.fileName || d.title);
                              } catch (err: any) {
                                setError(err.message);
                              }
                            }}
                          >
                            Download ({Math.max(1, Math.round((d.sizeBytes || 0) / 1024))} KB)
                          </button>
                        ) : (
                          <span className="fg-badge fg-badge-muted">Synthetic seed</span>
                        )}
                      </td>
                      <td>{d.verifiedBy || "—"}</td>
                      <td>
                        {d.status !== "verified" && (
                          <div style={{ display: "flex", gap: 6 }}>
                            <button className="fg-btn fg-btn-sm" onClick={() => handleVerify(d.id, "verified")}>
                              <ShieldCheck size={13} /> Verify
                            </button>
                            <button className="fg-btn fg-btn-sm" onClick={() => handleVerify(d.id, "rejected")}>
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {["documents", "enrollment", "lessons", "learning", "account", "activity"].includes(tab) ? (
          <div style={{ textAlign: "center", padding: "56px 24px" }}>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: "#0f1b30" }}>
              {({ documents: "Documents & Signature", enrollment: "Enrollments", lessons: "Lesson History", learning: "Progress & Licence", account: "Account", activity: "Activity" } as Record<string, string>)[tab]}
            </h3>
            <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "#64748b" }}>
              Under Development
            </p>
          </div>
        ) : null}

        {false && tab === "enrollment" && (
          <div className="fg-table-wrap">
            <table className="fg-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Course Snapshot</th>
                  <th>Entitlement</th>
                  <th>Plan</th>
                  <th>Status</th>
                  <th className="num">Snapshot Price</th>
                  <th>Enrolled</th>
                </tr>
              </thead>
              <tbody>
                {enrollments.length === 0 ? (
                  <tr><td colSpan={7} className="fg-empty">No enrollments yet.</td></tr>
                ) : enrollments.map((e) => (
                  <tr key={e.id}>
                    <td style={{ fontWeight: 700 }}>{e.id}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{e.courseName} ({e.courseCode})</div>
                      <div style={{ fontSize: 12, color: "var(--fg-muted)" }}>
                        {e.includesLicenceAssistance ? "Includes Licence, RTO & Test Car" : formatLabel(e.vehicleType)}
                      </div>
                    </td>
                    <td>{e.includedLessons > 0 ? `${e.includedLessons} × ${e.durationMin}m` : `Pay/lesson (${e.durationMin}m)`}</td>
                    <td>{formatLabel(e.paymentPlan)}</td>
                    <td><StatusBadge value={e.status} /></td>
                    <td className="num" style={{ fontWeight: 600 }}>{formatINR(e.pricePaise)}</td>
                    <td>{formatDate(e.enrolledOn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {false && tab === "lessons" && (
          <div>
            <div style={{ fontSize: 12, color: "var(--fg-muted)", marginBottom: 10 }}>
              Read live from Rutraj's Operations API (source: <strong>{data?.peerSource}</strong>). Office never duplicates booking/remaining-lesson counters.
            </div>
            <div className="fg-table-wrap">
              <table className="fg-table">
                <thead>
                  <tr>
                    <th>Lesson</th>
                    <th>Kind</th>
                    <th>Schedule</th>
                    <th>Vehicle</th>
                    <th>Instructor</th>
                    <th>Status</th>
                    <th className="num">Minutes</th>
                  </tr>
                </thead>
                <tbody>
                  {lessons.length === 0 ? (
                    <tr><td colSpan={7} className="fg-empty">No lesson records found.</td></tr>
                  ) : lessons.map((l) => (
                    <tr key={l.id}>
                      <td style={{ fontWeight: 600 }}>{l.id}</td>
                      <td>{formatLabel(l.kind)}</td>
                      <td>{l.start?.slice(0, 16).replace("T", " ")}</td>
                      <td>{l.vehicleId}</td>
                      <td>{l.instructorId}</td>
                      <td><StatusBadge value={l.status} /></td>
                      <td className="num">{l.actualMinutes || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {false && tab === "learning" && (
          <div>
            <div style={{ fontSize: 12, color: "var(--fg-muted)", marginBottom: 12 }}>
              Read live from Shantanu's Learning/Support API (source: <strong>{data?.peerSource}</strong>).
            </div>
            {!learningSummary ? (
              <div className="fg-empty">No learning summary available.</div>
            ) : (
              <div className="fg-grid-2">
                <div style={{ border: "1px solid var(--fg-border)", borderRadius: 10, padding: 14 }}>
                  <h3 style={{ marginTop: 0, fontSize: 14.5 }}>Licence & Readiness</h3>
                  <table className="fg-table">
                    <tbody>
                      <tr><th>Licence Stage</th><td><StatusBadge value={learningSummary.licenceStage || "documents_pending"} /></td></tr>
                      <tr><th>Mock Test Best</th><td>{learningSummary.mockBestPercent != null ? `${learningSummary.mockBestPercent}%` : "—"}</td></tr>
                      <tr><th>Theory Ready</th><td>{learningSummary.ready ? <span className="fg-badge fg-badge-ok"><Check size={12} /> Ready</span> : <span className="fg-badge fg-badge-warn">Needs Prep</span>}</td></tr>
                      <tr><th>LL Issue Date</th><td>{formatDate(learningSummary.llIssueDate)}</td></tr>
                      <tr><th>Next Test Date</th><td>{formatDate(learningSummary.nextTestDate)}</td></tr>
                    </tbody>
                  </table>
                </div>
                <div style={{ border: "1px solid var(--fg-border)", borderRadius: 10, padding: 14 }}>
                  <h3 style={{ marginTop: 0, fontSize: 14.5 }}>Practical Skill Ratings (out of 5)</h3>
                  {Object.keys(learningSummary.skills || {}).length === 0 ? (
                    <div className="fg-empty">No ratings recorded yet.</div>
                  ) : (
                    <table className="fg-table">
                      <tbody>
                        {Object.entries(learningSummary.skills).map(([k, v]: [string, any]) => (
                          <tr key={k}>
                            <th>{formatLabel(k)}</th>
                            <td className="num" style={{ fontWeight: 700, color: Number(v) <= 2 ? "var(--fg-bad)" : "var(--fg-ok)" }}>
                              {v} / 5
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {false && tab === "account" && (
          <div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
              <button className="fg-btn fg-btn-primary fg-btn-sm" onClick={onOpenBilling}>Open Billing Module</button>
            </div>
            <div className="fg-table-wrap">
              <table className="fg-table">
                <thead>
                  <tr>
                    <th>Invoice #</th>
                    <th>Date</th>
                    <th className="num">Total</th>
                    <th className="num">Paid</th>
                    <th className="num">Due</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.length === 0 ? (
                    <tr><td colSpan={6} className="fg-empty">No invoices recorded.</td></tr>
                  ) : invoices.map((i) => (
                    <tr key={i.id}>
                      <td style={{ fontWeight: 600 }}>{i.invoiceNumber}</td>
                      <td>{formatDate(i.issueDate)}</td>
                      <td className="num">{formatINR(i.totalPaise)}</td>
                      <td className="num" style={{ color: "var(--fg-ok)" }}>{formatINR(i.paidPaise)}</td>
                      <td className="num" style={{ fontWeight: 650, color: i.duePaise > 0 ? "var(--fg-bad)" : "var(--fg-ok)" }}>{formatINR(i.duePaise)}</td>
                      <td><StatusBadge value={i.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {false && tab === "activity" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {enquiries.flatMap((enq) =>
              enq.events.map((ev) => ({ ...ev, enqId: enq.id }))
            ).length === 0 ? (
              <div className="fg-empty">No enquiry activity history.</div>
            ) : (
              enquiries.flatMap((enq) =>
                enq.events.map((ev) => (
                  <div key={ev.id} style={{ border: "1px solid var(--fg-border)", borderRadius: 9, padding: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <strong>{formatLabel(ev.eventType)} ({enq.id})</strong>
                      <span style={{ fontSize: 12, color: "var(--fg-muted)" }}>{formatDate(ev.createdAt)}</span>
                    </div>
                    <div style={{ fontSize: 13, color: "var(--fg-muted)", marginTop: 2 }}>{ev.note}</div>
                  </div>
                ))
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
