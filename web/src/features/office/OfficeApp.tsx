import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  CreditCard,
  Menu,
  PhoneIncoming,
  Users,
  Wallet,
} from "lucide-react";
import "./office.css";
import { officeApi, setApiUserId } from "./api";
import type { DemoUser } from "./types";
import { EnquiriesPage } from "./pages/EnquiriesPage";
import { StudentsPage } from "./pages/StudentsPage";
import { StudentProfilePage } from "./pages/StudentProfilePage";
import { CoursesPage } from "./pages/CoursesPage";
import { EnrollmentsPage } from "./pages/EnrollmentsPage";
import { BillingPage } from "./pages/BillingPage";
import { PayrollPage } from "./pages/PayrollPage";
import { ReportsPage } from "./pages/ReportsPage";

type ViewKey = "enquiries" | "students" | "courses" | "enrollments" | "billing" | "payroll" | "reports";

const NAV_ITEMS: { key: ViewKey; label: string; icon: React.ComponentType<any> }[] = [
  { key: "reports", label: "Owner Dashboard", icon: BarChart3 },
  { key: "enquiries", label: "Enquiries & CRM", icon: PhoneIncoming },
  { key: "students", label: "Students & Docs", icon: Users },
  { key: "courses", label: "Courses", icon: BookOpen },
  { key: "enrollments", label: "Enrollments", icon: ClipboardList },
  { key: "billing", label: "Billing & Payments", icon: CreditCard },
  { key: "payroll", label: "Instructor Payroll", icon: Wallet },
];

const SUBTITLES: Record<ViewKey, string> = {
  reports: "Live revenue, conversion, payroll, and fleet cost analytics",
  enquiries: "Manage phone, walk-in, and WhatsApp leads through enrollment",
  students: "Search student profiles, verify documents, signatures, and parent links",
  courses: "Manage the four driving school courses and extra lesson pricing",
  enrollments: "Create enrollments with immutable course price snapshots",
  billing: "Invoices, GST, government pass-through fees, payments, and charge sync",
  payroll: "Instructor payouts from completed actual teaching minutes",
};

function viewFromPath(pathname: string): ViewKey {
  const seg = pathname.replace(/^\/office\/?/, "").split("/")[0] as ViewKey;
  if (["reports", "enquiries", "students", "courses", "enrollments", "billing", "payroll"].includes(seg)) {
    return seg;
  }
  return "reports";
}

export function OfficeApp({ embedded = false }: { embedded?: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [view, setView] = useState<ViewKey>(() => (embedded ? viewFromPath(location.pathname) : "reports"));
  const [selectedLearnerId, setSelectedLearnerId] = useState<string | null>(null);
  const [demoUsers, setDemoUsers] = useState<DemoUser[]>([]);
  const [activeUserId, setActiveUserId] = useState("U_ADMIN");
  const [mockPeers, setMockPeers] = useState<boolean>(true);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (embedded) {
      const next = viewFromPath(location.pathname);
      if (next !== view) {
        setView(next);
        setSelectedLearnerId(null);
      }
    }
  }, [location.pathname, embedded]);

  useEffect(() => {
    officeApi.getHealth().then((h) => setMockPeers(h.mockPeers)).catch(() => {});
    officeApi.getDemoUsers().then(setDemoUsers).catch(() => {});
  }, []);

  const handleSwitchUser = (uid: string) => {
    setApiUserId(uid);
    setActiveUserId(uid);
    setSelectedLearnerId(null);
    if (uid === "P01" || uid === "U_L01" || uid === "U_L02") {
      setView("students");
      if (embedded) navigate("/office/students");
    }
  };

  const openLearner = (learnerId: string) => {
    setSelectedLearnerId(learnerId);
    setView("students");
    if (embedded) navigate("/office/students");
    setDrawerOpen(false);
  };

  const navClick = (k: ViewKey) => {
    setSelectedLearnerId(null);
    setView(k);
    if (embedded) navigate(`/office/${k}`);
    setDrawerOpen(false);
  };

  const title = selectedLearnerId
    ? `Student Profile — ${selectedLearnerId}`
    : NAV_ITEMS.find((i) => i.key === view)?.label || "Office";

  if (embedded) {
    return (
      <div style={{ paddingBottom: 24 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            marginBottom: 18,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: "#0f1b30", letterSpacing: "-0.02em" }}>
              {title}
            </h1>
            <p style={{ margin: "2px 0 0", fontSize: 13, color: "#64748b" }}>
              {selectedLearnerId ? "Complete profile, documents, signature, lessons, licence & billing" : SUBTITLES[view]}
            </p>
          </div>
          <div className="fg-role-switch" style={{ background: "#fff", padding: "6px 10px", borderRadius: 10, border: "1px solid #e2e8f0" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "#64748b" }}>Demo Role:</span>
            <select
              className="fg-select"
              style={{ width: 215, padding: "4px 8px", fontSize: 12.5, border: "none", background: "transparent", fontWeight: 600 }}
              value={activeUserId}
              onChange={(e) => handleSwitchUser(e.target.value)}
            >
              {demoUsers.length === 0 ? (
                <option value="U_ADMIN">Atharv (Owner / Admin)</option>
              ) : (
                demoUsers.map((u) => (
                  <option key={u.userId} value={u.userId}>
                    {u.displayName} [{u.role}]
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        <div key={`${activeUserId}-${view}-${selectedLearnerId || ""}`}>
          {view === "enquiries" && <EnquiriesPage onOpenLearner={openLearner} />}
          {view === "students" &&
            (selectedLearnerId ? (
              <StudentProfilePage
                learnerId={selectedLearnerId}
                onBack={() => setSelectedLearnerId(null)}
                onOpenBilling={() => navClick("billing")}
              />
            ) : (
              <StudentsPage onSelect={openLearner} />
            ))}
          {view === "courses" && <CoursesPage />}
          {view === "enrollments" && <EnrollmentsPage onOpenLearner={openLearner} />}
          {view === "billing" && <BillingPage />}
          {view === "payroll" && <PayrollPage />}
          {view === "reports" && <ReportsPage onOpenLearner={openLearner} />}
        </div>
      </div>
    );
  }

  return (
    <div className="fg-shell">
      <aside className={`fg-sidebar ${drawerOpen ? "open" : ""}`}>
        <div className="fg-brand">
          <div className="fg-brand-mark">FG</div>
          <div>
            FirstGear
            <span className="fg-brand-sub">Office · feat/office-v2</span>
          </div>
        </div>

        <nav className="fg-nav">
          {NAV_ITEMS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              className={`fg-nav-btn ${view === key ? "active" : ""}`}
              onClick={() => navClick(key)}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="fg-sidebar-footer">
          <div>Domain: <strong>office</strong></div>
          <div>Peers: <strong>{mockPeers ? "Mock Mode" : "Live API"}</strong></div>
        </div>
      </aside>

      <div className="fg-main">
        <header className="fg-topbar">
          <div className="fg-topbar-title">
            <button className="fg-btn fg-btn-sm fg-mobile-toggle" onClick={() => setDrawerOpen(!drawerOpen)}>
              <Menu size={16} />
            </button>
            <h1>{title}</h1>
          </div>

          <div className="fg-role-switch">
            <span style={{ fontSize: 12, color: "var(--fg-muted)" }}>Demo Role:</span>
            <select
              className="fg-select"
              style={{ width: 225, padding: "6px 10px" }}
              value={activeUserId}
              onChange={(e) => handleSwitchUser(e.target.value)}
            >
              {demoUsers.length === 0 ? (
                <option value="U_ADMIN">Atharv (Owner / Admin)</option>
              ) : (
                demoUsers.map((u) => (
                  <option key={u.userId} value={u.userId}>
                    {u.displayName} [{u.role}]
                  </option>
                ))
              )}
            </select>
          </div>
        </header>

        <main className="fg-content" key={`${activeUserId}-${view}-${selectedLearnerId || ""}`}>
          {view === "enquiries" && <EnquiriesPage onOpenLearner={openLearner} />}
          {view === "students" &&
            (selectedLearnerId ? (
              <StudentProfilePage
                learnerId={selectedLearnerId}
                onBack={() => setSelectedLearnerId(null)}
                onOpenBilling={() => navClick("billing")}
              />
            ) : (
              <StudentsPage onSelect={openLearner} />
            ))}
          {view === "courses" && <CoursesPage />}
          {view === "enrollments" && <EnrollmentsPage onOpenLearner={openLearner} />}
          {view === "billing" && <BillingPage />}
          {view === "payroll" && <PayrollPage />}
          {view === "reports" && <ReportsPage onOpenLearner={openLearner} />}
        </main>
      </div>
    </div>
  );
}
