import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { apiRequest } from './shared/api';
import { useAuth } from './shared/auth';
import { Layout } from './shared/components/Layout';
import { LoginPage } from './shared/components/LoginPage';
import { LoadingState } from './shared/components/ui';
import { UnderDevelopmentPage } from './shared/components/UnderDevelopmentPage';
import { OperationsRouter } from './features/operations/OperationsRouter';
import { FleetPage } from './features/support/pages/FleetPage';
import { DocumentsPage } from './features/support/pages/DocumentsPage';
import { MockTestPage } from './features/support/pages/MockTestPage';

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
        ? '/operations/my-lessons'
        : user.role === 'parent'
          ? '/operations/parent'
          : '/support/fleet';

  return (
    <Layout unreadCount={unreadCount}>
      <Routes>
        <Route path="/" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/support/fleet" element={<FleetPage />} />
        <Route path="/support/documents" element={<DocumentsPage />} />
        <Route path="/support/maintenance" element={<UnderDevelopmentPage moduleName="Maintenance" />} />
        <Route path="/support/fuel" element={<UnderDevelopmentPage moduleName="Fuel & Expenses" />} />
        <Route path="/support/breakdowns" element={<UnderDevelopmentPage moduleName="Breakdowns" />} />
        <Route path="/support/fines" element={<UnderDevelopmentPage moduleName="Traffic Fines" />} />
        <Route path="/support/licences" element={<UnderDevelopmentPage moduleName="Licence Tracker" />} />
        <Route path="/support/rto-tests" element={<UnderDevelopmentPage moduleName="RTO Driving Tests" />} />
        <Route path="/support/mock-test" element={<MockTestPage />} />
        <Route path="/support/readiness" element={<UnderDevelopmentPage moduleName="Theory Readiness" />} />
        <Route path="/support/notifications" element={<UnderDevelopmentPage moduleName="Notifications" />} />
        <Route path="/office/*" element={<UnderDevelopmentPage moduleName="Office Dashboard & CRM" />} />
        <Route path="/operations/*" element={<OperationsRouter />} />
        <Route path="*" element={<Navigate to={defaultRoute} replace />} />
      </Routes>
    </Layout>
  );
}
