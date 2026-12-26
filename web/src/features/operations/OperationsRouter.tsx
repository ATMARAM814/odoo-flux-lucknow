import React, { Suspense, lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from '../../shared/auth'
import { Spinner } from '../../shared/ui'

const InstructorsPage = lazy(() => import('./pages/InstructorsPage').then((m) => ({ default: m.InstructorsPage })))
const InstructorDashboardPage = lazy(() => import('./pages/InstructorDashboardPage').then((m) => ({ default: m.InstructorDashboardPage })))
const InstructorEarningsPage = lazy(() => import('./pages/InstructorEarningsPage').then((m) => ({ default: m.InstructorEarningsPage })))
const InstructorProfilePage = lazy(() => import('./pages/InstructorProfilePage').then((m) => ({ default: m.InstructorProfilePage })))
const TimetablePage = lazy(() => import('./pages/TimetablePage').then((m) => ({ default: m.TimetablePage })))
const MyLessonsPage = lazy(() => import('./pages/MyLessonsPage').then((m) => ({ default: m.MyLessonsPage })))
const InstructorProgressPage = lazy(() => import('./pages/InstructorProgressPage').then((m) => ({ default: m.InstructorProgressPage })))
const ProgressDashboardPage = lazy(() => import('./pages/ProgressDashboardPage').then((m) => ({ default: m.ProgressDashboardPage })))
const ParentPortalPage = lazy(() => import('./pages/ParentPortalPage').then((m) => ({ default: m.ParentPortalPage })))
const ParentRequestsPage = lazy(() => import('./pages/ParentRequestsPage').then((m) => ({ default: m.ParentRequestsPage })))
const DisruptionsPage = lazy(() => import('./pages/DisruptionsPage').then((m) => ({ default: m.DisruptionsPage })))
const DriverLookupPage = lazy(() => import('./pages/DriverLookupPage').then((m) => ({ default: m.DriverLookupPage })))

export const OperationsRouter: React.FC = () => {
  const { user } = useAuth()
  const role = user?.role || 'staff'
  const defaultPath =
    role === 'parent'
      ? 'parent'
      : role === 'learner'
        ? 'my-lessons'
        : role === 'instructor'
          ? 'my-dashboard'
          : 'calendar'

  return (
    <div className="space-y-4">
      <Suspense fallback={<Spinner label="Loading page..." />}>
        <Routes>
        <Route path="/" element={<Navigate to={defaultPath} replace />} />
        <Route path="my-dashboard" element={<InstructorDashboardPage />} />
        <Route path="my-earnings" element={<InstructorEarningsPage />} />
        <Route path="profile" element={<InstructorProfilePage />} />
        <Route path="instructors" element={<InstructorsPage />} />
        <Route path="calendar" element={<TimetablePage />} />
        <Route path="my-lessons" element={<MyLessonsPage />} />
        <Route path="instructor-log" element={<InstructorProgressPage />} />
        <Route path="progress/:learnerId" element={<ProgressDashboardPage />} />
        <Route path="parent" element={<ParentPortalPage />} />
        <Route path="parent-requests" element={<ParentRequestsPage />} />
        <Route path="disruptions" element={<DisruptionsPage />} />
        <Route path="driver-lookup" element={<DriverLookupPage />} />
        </Routes>
      </Suspense>
    </div>
  )
}
