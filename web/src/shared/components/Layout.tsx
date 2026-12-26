import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CalendarPlus,
  Car,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileCheck2,
  FileText,
  FileUp,
  Fuel,
  GraduationCap,
<<<<<<< HEAD
=======
  History,
>>>>>>> fa16251 (Add complete Student Portal, JWT bridge, auto trial account provisioning, and Office/Operations fixes)
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
<<<<<<< HEAD
  Search,
=======
  PhoneIncoming,
  Settings,
>>>>>>> fa16251 (Add complete Student Portal, JWT bridge, auto trial account provisioning, and Office/Operations fixes)
  ShieldAlert,
  Sun,
  TrendingUp,
  User,
<<<<<<< HEAD
  UserCheck,
=======
>>>>>>> fa16251 (Add complete Student Portal, JWT bridge, auto trial account provisioning, and Office/Operations fixes)
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../auth';
import { useTheme } from '../theme';
import { ROLE_LABELS } from '../types';

interface NavGroup {
  label: string;
  items: { to: string; label: string; icon: React.ReactNode; roles?: string[]; badge?: string }[];
}

export function Layout({
  children,
  unreadCount = 0,
}: {
  children: React.ReactNode;
  unreadCount?: number;
}) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);

<<<<<<< HEAD
  const allNavItems: { to: string; label: string; icon: React.ReactNode; roles?: string[] }[] = [
    // Instructor starts with Dashboard first
    { to: '/operations/my-dashboard', label: 'My Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, roles: ['instructor'] },
    // Learner starts with My Lessons first
    { to: '/operations/my-lessons', label: 'My Lessons', icon: <Car className="h-4 w-4" />, roles: ['learner'] },
    // Core Operations
    { to: '/operations/calendar', label: 'Timetable & Scheduler', icon: <CalendarDays className="h-4 w-4" />, roles: ['admin', 'staff', 'instructor', 'learner'] },
    { to: '/operations/instructors', label: 'Instructors & Shifts', icon: <Users className="h-4 w-4" />, roles: ['admin', 'staff'] },
    { to: '/operations/instructor-log', label: 'Lesson Feedback', icon: <ClipboardCheck className="h-4 w-4" />, roles: ['admin', 'staff', 'instructor'] },
=======
  const studentNavGroups: NavGroup[] = [
    {
      label: 'My Journey',
      items: [
        { to: '/student/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
        { to: '/student/profile', label: 'My Profile', icon: <User className="h-4 w-4" /> },
        { to: '/student/course', label: 'My Course', icon: <BookOpen className="h-4 w-4" /> },
      ],
    },
    {
      label: 'Lessons & Progress',
      items: [
        { to: '/student/book', label: 'Book a Lesson', icon: <CalendarPlus className="h-4 w-4" /> },
        { to: '/student/schedule', label: 'My Schedule', icon: <CalendarDays className="h-4 w-4" /> },
        { to: '/student/history', label: 'Lesson History', icon: <History className="h-4 w-4" /> },
        { to: '/student/progress', label: 'Driving Progress', icon: <TrendingUp className="h-4 w-4" /> },
      ],
    },
    {
      label: 'Tests, Licence & Docs',
      items: [
        { to: '/student/mock-tests', label: 'Mock Tests', icon: <ClipboardCheck className="h-4 w-4" /> },
        { to: '/student/licence', label: 'Driving Licence', icon: <FileCheck2 className="h-4 w-4" /> },
        { to: '/student/documents', label: 'Documents', icon: <FileUp className="h-4 w-4" /> },
        { to: '/student/payments', label: 'Payments & Invoices', icon: <CreditCard className="h-4 w-4" /> },
      ],
    },
    {
      label: 'Account',
      items: [
        { to: '/student/notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
        { to: '/student/support', label: 'Feedback & Support', icon: <MessageSquare className="h-4 w-4" /> },
        { to: '/student/settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
      ],
    },
  ];

  const navGroups: NavGroup[] = user?.role === 'learner' ? studentNavGroups : [
>>>>>>> fa16251 (Add complete Student Portal, JWT bridge, auto trial account provisioning, and Office/Operations fixes)
    {
      to: user?.role === 'learner' && user.learnerId ? `/operations/progress/${user.learnerId}` : '/operations/progress/L01',
      label: 'Driving Progress',
      icon: <TrendingUp className="h-4 w-4" />,
      roles: ['admin', 'staff', 'instructor', 'learner'],
    },
    { to: '/operations/parent', label: 'Parent Portal', icon: <UserCheck className="h-4 w-4" />, roles: ['admin', 'staff', 'parent'] },
    { to: '/operations/disruptions', label: 'Disruptions', icon: <AlertTriangle className="h-4 w-4" />, roles: ['admin', 'staff', 'mechanic'] },
    { to: '/operations/driver-lookup', label: 'Driver Lookup', icon: <Search className="h-4 w-4" />, roles: ['admin', 'staff', 'instructor', 'mechanic'] },
    // Fleet & Support items
    { to: '/support/fleet', label: 'Fleet & Vehicles', icon: <Car className="h-4 w-4" />, roles: ['admin', 'staff', 'mechanic'] },
    { to: '/support/documents', label: 'Vehicle Documents', icon: <FileText className="h-4 w-4" />, roles: ['admin', 'staff', 'mechanic'] },
    { to: '/support/maintenance', label: 'Maintenance', icon: <Wrench className="h-4 w-4" />, roles: ['admin', 'staff', 'mechanic'] },
    { to: '/support/fuel', label: 'Fuel & Expenses', icon: <Fuel className="h-4 w-4" />, roles: ['admin', 'staff', 'mechanic'] },
    { to: '/support/breakdowns', label: 'Breakdowns', icon: <AlertTriangle className="h-4 w-4" />, roles: ['admin', 'staff', 'instructor', 'mechanic'] },
    { to: '/support/fines', label: 'Traffic Fines', icon: <ShieldAlert className="h-4 w-4" />, roles: ['admin', 'staff'] },
    // Licences & Testing
    { to: '/support/licences', label: 'Licence Tracker', icon: <FileCheck2 className="h-4 w-4" />, roles: ['admin', 'staff', 'learner', 'parent'] },
    { to: '/support/rto-tests', label: 'RTO Driving Tests', icon: <ClipboardCheck className="h-4 w-4" />, roles: ['admin', 'staff', 'learner', 'parent'] },
    { to: '/support/mock-test', label: 'Mock Tests', icon: <BookOpen className="h-4 w-4" />, roles: ['admin', 'staff', 'learner', 'parent'] },
    { to: '/support/readiness', label: 'Theory Readiness', icon: <GraduationCap className="h-4 w-4" />, roles: ['admin', 'staff', 'instructor', 'learner', 'parent'] },
    { to: '/support/notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
    // Office
    { to: '/office/reports', label: 'Office & Billing', icon: <BarChart3 className="h-4 w-4" />, roles: ['admin', 'staff'] },
    // Profile ALWAYS at the end for instructor
    { to: '/operations/profile', label: 'My Profile', icon: <User className="h-4 w-4" />, roles: ['instructor'] },
  ];

<<<<<<< HEAD
  const renderNav = () => {
    const visible = allNavItems.filter(
      (item) => !item.roles || (user && item.roles.includes(user.role)),
    );
    return (
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visible.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition ${
                isActive
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-navy-100 hover:bg-navy-800 hover:text-white'
              }`
            }
          >
            <span className="flex items-center gap-2.5">
              {item.icon}
              {item.label}
            </span>
            {item.to === '/support/notifications' && unreadCount > 0 && (
              <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                {unreadCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
    );
  };
=======
  const renderNav = () => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
      {navGroups.map((group) => {
        const visible = group.items.filter(
          (item) => !item.roles || (user && item.roles.includes(user.role)),
        );
        if (visible.length === 0) return null;
        return (
          <div key={group.label}>
            <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-navy-300">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {visible.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition ${
                      isActive
                        ? 'bg-teal-600 text-white shadow-sm'
                        : 'text-navy-100 hover:bg-navy-800 hover:text-white'
                    }`
                  }
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    {item.label}
                  </span>
                  {item.to === '/support/notifications' && unreadCount > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                  {item.badge && (
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-medium text-navy-300 bg-navy-800">
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
>>>>>>> fa16251 (Add complete Student Portal, JWT bridge, auto trial account provisioning, and Office/Operations fixes)

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 dark:bg-navy-950">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-navy-900 text-white border-r border-navy-800">
        <div className="flex h-16 items-center gap-2.5 border-b border-navy-800 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600 text-white font-bold">
            FG
          </div>
          <div>
            <p className="text-sm font-bold leading-tight">FirstGear</p>
            <p className="text-[11px] text-navy-300">Driving School ERP</p>
          </div>
        </div>
        {renderNav()}
        <div className="border-t border-navy-800 p-3 text-xs text-navy-300">
          <p className="font-medium text-white truncate">{user?.name}</p>
          <p>{user ? ROLE_LABELS[user.role] : ''}</p>
        </div>
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-navy-950/60" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-50 flex w-64 flex-col bg-navy-900 text-white">
            <div className="flex h-16 items-center justify-between border-b border-navy-800 px-4">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 font-bold">FG</div>
                <span className="font-bold">FirstGear</span>
              </div>
              <button onClick={() => setSidebarOpen(false)} className="p-1 text-navy-300 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNav()}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 dark:border-navy-800 bg-white dark:bg-navy-900 px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block">
              <p className="text-sm font-semibold text-navy-900 dark:text-white">Pune Branch · Support & Fleet Suite</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Asia/Kolkata</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800"
              title="Toggle light/dark mode"
            >
              {theme === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
            </button>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-navy-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
