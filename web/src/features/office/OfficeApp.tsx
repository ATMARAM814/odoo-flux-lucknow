import React, { Suspense, lazy, useEffect, useState } from "react";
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
const EnquiriesPage = lazy(() => import("./pages/EnquiriesPage").then((m) => ({ default: m.EnquiriesPage })));
const StudentsPage = lazy(() => import("./pages/StudentsPage").then((m) => ({ default: m.StudentsPage })));
const StudentProfilePage = lazy(() => import("./pages/StudentProfilePage").then((m) => ({ default: m.StudentProfilePage })));
const CoursesPage = lazy(() => import("./pages/CoursesPage").then((m) => ({ default: m.CoursesPage })));
const EnrollmentsPage = lazy(() => import("./pages/EnrollmentsPage").then((m) => ({ default: m.EnrollmentsPage })));
const BillingPage = lazy(() => import("./pages/BillingPage").then((m) => ({ default: m.BillingPage })));
const PayrollPage = lazy(() => import("./pages/PayrollPage").then((m) => ({ default: m.PayrollPage })));
const ReportsPage = lazy(() => import("./pages/ReportsPage").then((m) => ({ default: m.ReportsPage })));

type ViewKey = "enquiries" | "students" | "courses" | "enrollments" | "billing" | "payroll" | "reports";

const NAV_ITEMS: { key: ViewKey; label: string; icon: React.ComponentType<any> }[] = [
  { key: "reports", label: "Owner Dashboard", icon: BarChart3 },
  { key: "enquiries", label: "Enquiries & CRM", icon: PhoneIncoming },
  { key: "students", label: "Students & Docs", icon: Users },
  { key: "courses", label: "Courses", icon: BookOpen },
  { key: "enrollments", label: "Enrollments", icon: ClipboardList },
  { key: "billing", label: "Billing & Payments", icon: CreditCard },
];

const SUBTITLES: Record<ViewKey, string> = {
  reports: "Live revenue, conversion, payroll, and fleet cost analytics",
  enquiries: "Manage phone, walk-in, and WhatsApp leads through enrollment",
  students: "Search student profiles, verify documents, signatures, and parent links",
  courses: "Manage the four driving school courses and extra lesson pricing",
  enrollments: "View active student course enrollments and lesson entitlements",
  billing: "Invoices, GST, government pass-through fees, payments, and charge sync",
  payroll: "Instructor payouts from completed actual teaching minutes",
};

const UNDER_DEV_VIEWS = new Set<ViewKey>();

function UnderDevelopmentCard({ title }: { title: string }) {
  return (
    <div className="fg-card" style={{ textAlign: "center", padding: "64px 24px" }}>
      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: "#0f1b30" }}>
        {title}
      </h2>
      <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "#64748b" }}>
        Under Development
      </p>
    </div>
  );
}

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
        </div>

        <div key={`${activeUserId}-${view}-${selectedLearnerId || ""}`}>
          {UNDER_DEV_VIEWS.has(view) ? (
            <UnderDevelopmentCard title={title} />
          ) : (
            <>
            <Suspense fallback={<div className="fg-empty">Loading...</div>}>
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
            </Suspense>
            </>
          )}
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
                <option value="U_ADMIN">Owner / Admin</option>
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
