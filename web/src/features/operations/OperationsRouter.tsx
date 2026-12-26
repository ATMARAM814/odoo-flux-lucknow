import React from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { InstructorsPage } from './pages/InstructorsPage'
import { TimetablePage } from './pages/TimetablePage'
import { MyLessonsPage } from './pages/MyLessonsPage'
import { InstructorProgressPage } from './pages/InstructorProgressPage'
import { ProgressDashboardPage } from './pages/ProgressDashboardPage'
import { ParentPortalPage } from './pages/ParentPortalPage'
import { DisruptionsPage } from './pages/DisruptionsPage'
import { DriverLookupPage } from './pages/DriverLookupPage'

export const OperationsRouter: React.FC = () => (
  <Routes>
    <Route path="/" element={<Navigate to="calendar" replace />} />
    <Route path="instructors" element={<InstructorsPage />} />
    <Route path="calendar" element={<TimetablePage />} />
    <Route path="my-lessons" element={<MyLessonsPage />} />
    <Route path="instructor-log" element={<InstructorProgressPage />} />
    <Route path="progress/:learnerId" element={<ProgressDashboardPage />} />
    <Route path="parent" element={<ParentPortalPage />} />
    <Route path="disruptions" element={<DisruptionsPage />} />
    <Route path="driver-lookup" element={<DriverLookupPage />} />
  </Routes>
)
