import React from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from '../../shared/auth'
import { InstructorsPage } from './pages/InstructorsPage'
import { InstructorDashboardPage } from './pages/InstructorDashboardPage'
import { InstructorEarningsPage } from './pages/InstructorEarningsPage'
import { InstructorProfilePage } from './pages/InstructorProfilePage'
import { TimetablePage } from './pages/TimetablePage'
import { MyLessonsPage } from './pages/MyLessonsPage'
import { InstructorProgressPage } from './pages/InstructorProgressPage'
import { ProgressDashboardPage } from './pages/ProgressDashboardPage'
import { ParentPortalPage } from './pages/ParentPortalPage'
import { DisruptionsPage } from './pages/DisruptionsPage'
import { DriverLookupPage } from './pages/DriverLookupPage'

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
        <Route path="disruptions" element={<DisruptionsPage />} />
        <Route path="driver-lookup" element={<DriverLookupPage />} />
      </Routes>
    </div>
  )
}
