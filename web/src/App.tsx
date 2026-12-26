import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { apiRequest } from './shared/api';
import { useAuth } from './shared/auth';
import { Layout } from './shared/components/Layout';
import { LoginPage } from './shared/components/LoginPage';
import { LoadingState } from './shared/components/ui';
import { UnderDevelopmentPage } from './shared/components/UnderDevelopmentPage';
import { OfficeApp } from './features/office/OfficeApp';
import { OperationsRouter } from './features/operations/OperationsRouter';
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

function UnderDevPage({ title }: { title: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm dark:border-navy-800 dark:bg-navy-900">
      <h2 className="text-lg font-semibold text-navy-900 dark:text-white">{title}</h2>
      <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">Under Development</p>
    </div>
  );
}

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

  if (!user) return <LoginPage />;

  const defaultRoute =
    user.role === 'instructor'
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

        {/* Unified Student Portal (14 sections, role-gated) */}
        <Route path="/student/dashboard" element={<StudentDashboardPage />} />
        <Route path="/student/profile" element={<StudentProfilePortalPage />} />
        <Route path="/student/course" element={<StudentCoursePage />} />
        <Route path="/student/book" element={<StudentBookLessonPage />} />
        <Route path="/student/schedule" element={<StudentSchedulePage />} />
        <Route path="/student/history" element={<StudentHistoryPage />} />
        <Route path="/student/progress" element={<UnderDevPage title="Driving Progress" />} />
        <Route path="/student/mock-tests" element={<UnderDevPage title="Mock Tests" />} />
        <Route path="/student/licence" element={<UnderDevPage title="Driving Licence" />} />
        <Route path="/student/rto-tests" element={<UnderDevPage title="RTO Tests" />} />
        <Route path="/student/documents" element={<UnderDevPage title="Documents" />} />
        <Route path="/student/payments" element={<UnderDevPage title="Payments & Invoices" />} />
        <Route path="/student/notifications" element={<UnderDevPage title="Notifications" />} />
        <Route path="/student/support" element={<UnderDevPage title="Feedback & Support" />} />
        <Route path="/student/settings" element={<UnderDevPage title="Settings" />} />

        {/* Support & Fleet */}
        <Route path="/support/fleet" element={<FleetPage />} />
        <Route path="/support/documents" element={<DocumentsPage />} />
        <Route path="/support/maintenance" element={<UnderDevelopmentPage />} />
        <Route path="/support/fuel" element={<UnderDevelopmentPage />} />
        <Route path="/support/breakdowns" element={<UnderDevelopmentPage />} />
        <Route path="/support/fines" element={<UnderDevelopmentPage />} />
        <Route path="/support/licences" element={<UnderDevelopmentPage />} />
        <Route path="/support/rto-tests" element={<UnderDevelopmentPage />} />
        <Route path="/support/mock-test" element={<UnderDevelopmentPage />} />
        <Route path="/support/readiness" element={<UnderDevelopmentPage />} />
        <Route path="/support/notifications" element={<UnderDevelopmentPage />} />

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
