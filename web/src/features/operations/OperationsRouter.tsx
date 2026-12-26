import React from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { MyLessonsPage } from './pages/MyLessonsPage'
import { ProgressDashboardPage } from './pages/ProgressDashboardPage'
import { ParentPortalPage } from './pages/ParentPortalPage'
import { DisruptionsPage } from './pages/DisruptionsPage'
import { UnderDevelopmentPage } from '../../shared/components/UnderDevelopmentPage'

export const OperationsRouter: React.FC = () => (
  <Routes>
    <Route path="/" element={<Navigate to="calendar" replace />} />
    <Route path="instructors" element={<UnderDevelopmentPage moduleName="Instructors & Shifts" />} />
    <Route path="calendar" element={<UnderDevelopmentPage moduleName="Timetable & Bookings" />} />
    <Route path="my-lessons" element={<MyLessonsPage />} />
    <Route path="instructor-log" element={<UnderDevelopmentPage moduleName="Lesson Feedback Log" />} />
    <Route path="progress/:learnerId" element={<ProgressDashboardPage />} />
    <Route path="parent" element={<ParentPortalPage />} />
    <Route path="disruptions" element={<DisruptionsPage />} />
    <Route path="driver-lookup" element={<UnderDevelopmentPage moduleName="Driver Lookup" />} />
  </Routes>
)
