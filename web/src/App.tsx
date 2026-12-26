import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { apiRequest } from './shared/api';
import { useAuth } from './shared/auth';
import { Layout } from './shared/components/Layout';
import { LandingPage } from './shared/components/LandingPage';
import { LoginPage } from './shared/components/LoginPage';
import { LoadingState } from './shared/components/ui';

// Route-level code splitting so each role downloads only the pages it visits
const OfficeApp = lazy(() => import('./features/office/OfficeApp').then((m) => ({ default: m.OfficeApp })));
const OperationsRouter = lazy(() => import('./features/operations/OperationsRouter').then((m) => ({ default: m.OperationsRouter })));
const AdminDashboardPage = lazy(() => import('./features/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })));

const StudentDashboardPage = lazy(() => import('./features/student/pages/StudentDashboardPage').then((m) => ({ default: m.StudentDashboardPage })));
const StudentProfilePortalPage = lazy(() => import('./features/student/pages/StudentProfilePortalPage').then((m) => ({ default: m.StudentProfilePortalPage })));
const StudentConnectParentPage = lazy(() => import('./features/student/pages/StudentConnectParentPage').then((m) => ({ default: m.StudentConnectParentPage })));
const StudentCoursePage = lazy(() => import('./features/student/pages/StudentCoursePage').then((m) => ({ default: m.StudentCoursePage })));
const StudentExploreCoursesPage = lazy(() => import('./features/student/pages/StudentExploreCoursesPage').then((m) => ({ default: m.StudentExploreCoursesPage })));
const StudentBookLessonPage = lazy(() => import('./features/student/pages/StudentBookLessonPage').then((m) => ({ default: m.StudentBookLessonPage })));
const StudentSchedulePage = lazy(() => import('./features/student/pages/StudentSchedulePage').then((m) => ({ default: m.StudentSchedulePage })));
const StudentHistoryPage = lazy(() => import('./features/student/pages/StudentHistoryPage').then((m) => ({ default: m.StudentHistoryPage })));
const StudentProgressPage = lazy(() => import('./features/student/pages/StudentProgressPage').then((m) => ({ default: m.StudentProgressPage })));
const StudentLicencePage = lazy(() => import('./features/student/pages/StudentLicencePage').then((m) => ({ default: m.StudentLicencePage })));
const StudentDocumentsPage = lazy(() => import('./features/student/pages/StudentDocumentsPage').then((m) => ({ default: m.StudentDocumentsPage })));
const StudentPaymentsPage = lazy(() => import('./features/student/pages/StudentPaymentsPage').then((m) => ({ default: m.StudentPaymentsPage })));
const StudentSupportPage = lazy(() => import('./features/student/pages/StudentSupportPage').then((m) => ({ default: m.StudentSupportPage })));
const StudentSettingsPage = lazy(() => import('./features/student/pages/StudentSettingsPage').then((m) => ({ default: m.StudentSettingsPage })));

const FleetPage = lazy(() => import('./features/support/pages/FleetPage').then((m) => ({ default: m.FleetPage })));
const DocumentsPage = lazy(() => import('./features/support/pages/DocumentsPage').then((m) => ({ default: m.DocumentsPage })));
const MaintenancePage = lazy(() => import('./features/support/pages/MaintenancePage').then((m) => ({ default: m.MaintenancePage })));
const FuelPage = lazy(() => import('./features/support/pages/FuelPage').then((m) => ({ default: m.FuelPage })));
const BreakdownsPage = lazy(() => import('./features/support/pages/BreakdownsPage').then((m) => ({ default: m.BreakdownsPage })));
const FinesPage = lazy(() => import('./features/support/pages/FinesPage').then((m) => ({ default: m.FinesPage })));
const LicencesPage = lazy(() => import('./features/support/pages/LicencesPage').then((m) => ({ default: m.LicencesPage })));
const RtoTestsPage = lazy(() => import('./features/support/pages/RtoTestsPage').then((m) => ({ default: m.RtoTestsPage })));
const MockTestPage = lazy(() => import('./features/support/pages/MockTestPage').then((m) => ({ default: m.MockTestPage })));
const MockTestManagerPage = lazy(() => import('./features/support/pages/MockTestManagerPage').then((m) => ({ default: m.MockTestManagerPage })));
const ReadinessPage = lazy(() => import('./features/support/pages/ReadinessPage').then((m) => ({ default: m.ReadinessPage })));
const NotificationsPage = lazy(() => import('./features/support/pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));

export default function App() {
  const { user, loading } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = useCallback(() => {
    if (!user) return;
    apiRequest<{ unreadCount: number }>('/support/alerts/unread-count')
      .then((res) => setUnreadCount(res.unreadCount))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    refreshUnread();
  }, [refreshUnread]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 dark:bg-navy-950">
        <LoadingState label="Initializing FirstGear..." />
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  const defaultRoute =
    user.role === 'admin'
      ? '/admin/dashboard'
      : user.role === 'instructor'
      ? '/operations/my-dashboard'
      : user.role === 'learner'
      ? '/student/dashboard'
      : user.role === 'parent'
      ? '/operations/parent'
      : '/support/fleet';

  return (
    <Layout unreadCount={unreadCount}>
      <Suspense fallback={<LoadingState label="Loading page..." />}>
        <Routes>
          <Route path="/" element={<Navigate to={defaultRoute} replace />} />
          <Route path="/login" element={<Navigate to={defaultRoute} replace />} />

          {/* Admin Dashboard Sections */}
          <Route
            path="/admin/dashboard"
            element={user.role === 'admin' ? <AdminDashboardPage activeTab="overview" /> : <Navigate to={defaultRoute} replace />}
          />
          <Route
            path="/admin/alerts"
            element={user.role === 'admin' ? <AdminDashboardPage activeTab="alerts" /> : <Navigate to={defaultRoute} replace />}
          />
          <Route
            path="/admin/users"
            element={user.role === 'admin' ? <AdminDashboardPage activeTab="staff" /> : <Navigate to={defaultRoute} replace />}
          />
          <Route
            path="/admin/staff"
            element={<Navigate to="/admin/users" replace />}
          />
          <Route
            path="/admin/reports"
            element={user.role === 'admin' ? <AdminDashboardPage activeTab="reports" /> : <Navigate to={defaultRoute} replace />}
          />
          <Route
            path="/admin/settings"
            element={user.role === 'admin' ? <AdminDashboardPage activeTab="settings" /> : <Navigate to={defaultRoute} replace />}
          />

          {/* Unified Student Portal */}
          <Route path="/student/dashboard" element={<StudentDashboardPage />} />
          <Route path="/student/profile" element={<StudentProfilePortalPage />} />
          <Route path="/student/connect-parent" element={<StudentConnectParentPage />} />
          <Route path="/student/course" element={<StudentCoursePage />} />
          <Route path="/student/courses" element={<StudentExploreCoursesPage />} />
          <Route path="/student/book" element={<StudentBookLessonPage />} />
          <Route path="/student/schedule" element={<StudentSchedulePage />} />
          <Route path="/student/history" element={<StudentHistoryPage />} />
          <Route path="/student/progress" element={<StudentProgressPage />} />
          <Route path="/student/mock-tests" element={<MockTestPage />} />
          <Route path="/student/licence" element={<LicencesPage />} />
          <Route path="/student/rto-tests" element={<Navigate to="/student/licence" replace />} />
          <Route path="/student/documents" element={<StudentDocumentsPage />} />
          <Route path="/student/payments" element={<StudentPaymentsPage />} />
          <Route path="/student/notifications" element={<NotificationsPage onUnreadChange={refreshUnread} />} />
          <Route path="/student/support" element={<StudentSupportPage />} />
          <Route path="/student/settings" element={<StudentSettingsPage />} />

          {/* Support & Fleet */}
          <Route
            path="/support/fleet"
            element={user.role === 'instructor' ? <Navigate to="/operations/my-dashboard" replace /> : <FleetPage />}
          />
          <Route path="/support/documents" element={<DocumentsPage />} />
          <Route path="/support/maintenance" element={<MaintenancePage />} />
          <Route path="/support/fuel" element={<FuelPage />} />
          <Route path="/support/breakdowns" element={<BreakdownsPage />} />
          <Route path="/support/fines" element={<FinesPage />} />
          <Route path="/support/licences" element={<LicencesPage />} />
          <Route path="/support/rto-tests" element={<Navigate to="/support/licences" replace />} />
          <Route
            path="/support/mock-test"
            element={
              user.role === 'parent'
                ? <Navigate to="/operations/parent" replace />
                : user.role === 'staff' || user.role === 'admin'
                ? <MockTestManagerPage />
                : <MockTestPage />
            }
          />
          <Route
            path="/support/readiness"
            element={user.role === 'staff' || user.role === 'admin' ? <Navigate to="/support/mock-test" replace /> : <ReadinessPage />}
          />
          <Route path="/support/notifications" element={<NotificationsPage onUnreadChange={refreshUnread} />} />

          {/* Office — Owner Dashboard & Payroll are Admin-only; learner billing stays with Office Staff */}
          <Route
            path="/office/reports"
            element={user.role === 'admin' ? <OfficeApp embedded /> : <Navigate to={defaultRoute} replace />}
          />
          <Route
            path="/office/payroll"
            element={user.role === 'admin' ? <OfficeApp embedded /> : <Navigate to={defaultRoute} replace />}
          />
          <Route
            path="/office/*"
            element={user.role === 'learner' ? <Navigate to="/student/dashboard" replace /> : <OfficeApp embedded />}
          />

          {/* Operations */}
          <Route path="/operations/*" element={<OperationsRouter />} />
          <Route path="*" element={<Navigate to={defaultRoute} replace />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
