import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { apiRequest } from './shared/api';
import { useAuth } from './shared/auth';
import { Layout } from './shared/components/Layout';
import { LoginPage } from './shared/components/LoginPage';
import { LoadingState } from './shared/components/ui';
import { OfficePlaceholder } from './features/office/OfficePlaceholder';
import { OperationsPlaceholder } from './features/operations/OperationsPlaceholder';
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

  if (!user) return <LoginPage />;

  const defaultRoute =
    user.role === 'learner' || user.role === 'parent' ? '/support/licences' : '/support/fleet';

  return (
    <Layout unreadCount={unreadCount}>
      <Routes>
        <Route path="/" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/support/fleet" element={<FleetPage />} />
        <Route path="/support/documents" element={<DocumentsPage />} />
        <Route path="/support/maintenance" element={<MaintenancePage />} />
        <Route path="/support/fuel" element={<FuelPage />} />
        <Route path="/support/breakdowns" element={<BreakdownsPage />} />
        <Route path="/support/fines" element={<FinesPage />} />
        <Route path="/support/licences" element={<LicencesPage />} />
        <Route path="/support/rto-tests" element={<RtoTestsPage />} />
        <Route path="/support/mock-test" element={<MockTestPage />} />
        <Route path="/support/readiness" element={<ReadinessPage />} />
        <Route path="/support/notifications" element={<NotificationsPage onUnreadChange={refreshUnread} />} />
        <Route path="/office/*" element={<OfficePlaceholder />} />
        <Route path="/operations/*" element={<OperationsPlaceholder />} />
        <Route path="*" element={<Navigate to={defaultRoute} replace />} />
      </Routes>
    </Layout>
  );
}
