import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { apiRequest } from './shared/api';
import { useAuth } from './shared/auth';
import { Layout } from './shared/components/Layout';
import { LoginPage } from './shared/components/LoginPage';
import { LoadingState } from './shared/components/ui';
import { OfficeApp } from './features/office/OfficeApp';
import { OperationsRouter } from './features/operations/OperationsRouter';
import { AdminDashboardPage } from './features/admin/AdminDashboardPage';
import { StudentDashboardPage } from './features/student/pages/StudentDashboardPage';
import { StudentProfilePortalPage } from './features/student/pages/StudentProfilePortalPage';
import { StudentCoursePage } from './features/student/pages/StudentCoursePage';
import { StudentBookLessonPage } from './features/student/pages/StudentBookLessonPage';
import { StudentSchedulePage } from './features/student/pages/StudentSchedulePage';
import { StudentHistoryPage } from './features/student/pages/StudentHistoryPage';
import { StudentProgressPage } from './features/student/pages/StudentProgressPage';
import { StudentDocumentsPage } from './features/student/pages/StudentDocumentsPage';
import { StudentPaymentsPage } from './features/student/pages/StudentPaymentsPage';
import { StudentSupportPage } from './features/student/pages/StudentSupportPage';
import { StudentSettingsPage } from './features/student/pages/StudentSettingsPage';
import { FleetPage } from './features/support/pages/FleetPage';
import { DocumentsPage } from './features/support/pages/DocumentsPage';
import { MaintenancePage } from './features/support/pages/MaintenancePage';
import { FuelPage } from './features/support/pages/FuelPage';
import { BreakdownsPage } from './features/support/pages/BreakdownsPage';
import { FinesPage } from './features/support/pages/FinesPage';
import { LicencesPage } from './features/support/pages/LicencesPage';
import { RtoTestsPage } from './features/support/pages/RtoTestsPage';
import { MockTestPage } from './features/support/pages/MockTestPage';
import { ReadinessPage } from './features/support/pages/ReadinessPage';
import { NotificationsPage } from './features/support/pages/NotificationsPage';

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
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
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
          path="/admin/reports"
          element={user.role === 'admin' ? <AdminDashboardPage activeTab="reports" /> : <Navigate to={defaultRoute} replace />}
        />
        <Route
          path="/admin/settings"
          element={user.role === 'admin' ? <AdminDashboardPage activeTab="settings" /> : <Navigate to={defaultRoute} replace />}
        />

        {/* Unified Student Portal (14 sections, role-gated) */}
        <Route path="/student/dashboard" element={<StudentDashboardPage />} />
        <Route path="/student/profile" element={<StudentProfilePortalPage />} />
        <Route path="/student/course" element={<StudentCoursePage />} />
        <Route path="/student/book" element={<StudentBookLessonPage />} />
        <Route path="/student/schedule" element={<StudentSchedulePage />} />
        <Route path="/student/history" element={<StudentHistoryPage />} />
        <Route path="/student/progress" element={<StudentProgressPage />} />
        <Route path="/student/mock-tests" element={<MockTestPage />} />
        <Route path="/student/licence" element={<LicencesPage />} />
        <Route path="/student/rto-tests" element={<RtoTestsPage />} />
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
        <Route
          path="/support/rto-tests"
          element={user.role === 'parent' ? <Navigate to="/operations/parent" replace /> : <RtoTestsPage />}
        />
        <Route
          path="/support/mock-test"
          element={user.role === 'parent' ? <Navigate to="/operations/parent" replace /> : <MockTestPage />}
        />
        <Route path="/support/readiness" element={<ReadinessPage />} />
        <Route path="/support/notifications" element={<NotificationsPage onUnreadChange={refreshUnread} />} />

        {/* Office — block learners from office/admin views */}
        <Route
          path="/office/*"
          element={user.role === 'learner' ? <Navigate to="/student/dashboard" replace /> : <OfficeApp embedded />}
        />

        {/* Operations */}
        <Route path="/operations/*" element={<OperationsRouter />} />
        <Route path="*" element={<Navigate to={defaultRoute} replace />} />
      </Routes>
    </Layout>
  );
}
