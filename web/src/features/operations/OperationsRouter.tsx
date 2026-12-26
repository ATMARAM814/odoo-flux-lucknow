import React from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import {
  AlertTriangle,
  Calendar,
  Car,
  ClipboardCheck,
  LayoutDashboard,
  Search,
  TrendingUp,
  User,
  UserCheck,
  Users,
} from 'lucide-react'
import { useAuth } from '../../shared/auth'
import { InstructorsPage } from './pages/InstructorsPage'
import { InstructorDashboardPage } from './pages/InstructorDashboardPage'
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
  const progressPath =
    role === 'learner' && user?.learnerId
      ? `/operations/progress/${user.learnerId}`
      : '/operations/progress/L01'

  const ALL_TABS = [
    {
      to: '/operations/my-dashboard',
      label: 'My Dashboard',
      icon: LayoutDashboard,
      roles: ['instructor'],
    },
    {
      to: '/operations/profile',
      label: 'My Profile',
      icon: User,
      roles: ['instructor'],
    },
    {
      to: '/operations/calendar',
      label: 'Timetable & Scheduler',
      icon: Calendar,
      roles: ['admin', 'staff', 'instructor', 'learner'],
    },
    {
      to: '/operations/my-lessons',
      label: 'My Lessons',
      icon: Car,
      roles: ['admin', 'staff', 'learner'],
    },
    {
      to: '/operations/instructors',
      label: 'Instructors & Shifts',
      icon: Users,
      roles: ['admin', 'staff'],
    },
    {
      to: '/operations/instructor-log',
      label: 'Lesson Feedback',
      icon: ClipboardCheck,
      roles: ['admin', 'staff', 'instructor'],
    },
    {
      to: progressPath,
      label: 'Driving Progress',
      icon: TrendingUp,
      roles: ['admin', 'staff', 'instructor', 'learner'],
    },
    {
      to: '/operations/parent',
      label: 'Parent Portal',
      icon: UserCheck,
      roles: ['admin', 'staff', 'parent'],
    },
    {
      to: '/operations/disruptions',
      label: 'Disruptions',
      icon: AlertTriangle,
      roles: ['admin', 'staff', 'mechanic'],
    },
    {
      to: '/operations/driver-lookup',
      label: 'Driver Lookup',
      icon: Search,
      roles: ['admin', 'staff', 'mechanic', 'instructor'],
    },
  ]

  const visibleTabs = ALL_TABS.filter((tab) => tab.roles.includes(role))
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
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-slate-700/70 dark:bg-navy-900">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-800'
                }`
              }
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </NavLink>
          )
        })}
      </div>

      <Routes>
        <Route path="/" element={<Navigate to={defaultPath} replace />} />
        <Route path="my-dashboard" element={<InstructorDashboardPage />} />
        <Route path="profile" element={<InstructorProfilePage />} />
        <Route
          path="instructors"
          element={role === 'instructor' ? <Navigate to="/operations/profile" replace /> : <InstructorsPage />}
        />
        <Route path="calendar" element={<TimetablePage />} />
        <Route path="my-lessons" element={<MyLessonsPage />} />
        <Route path="instructor-log" element={<InstructorProgressPage />} />
        <Route path="progress/:learnerId" element={<ProgressDashboardPage />} />
        <Route
          path="parent"
          element={role === 'instructor' ? <Navigate to="/operations/calendar" replace /> : <ParentPortalPage />}
        />
        <Route path="disruptions" element={<DisruptionsPage />} />
        <Route path="driver-lookup" element={<DriverLookupPage />} />
      </Routes>
    </div>
  )
}
