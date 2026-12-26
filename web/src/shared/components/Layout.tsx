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
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PhoneIncoming,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  TrendingUp,
  User,
  UserCheck,
  UserPlus,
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
  items: { to: string; label: string; icon: React.ReactNode; roles?: string[] }[];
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

  const studentNavGroups: NavGroup[] = [
    {
      label: 'My Journey',
      items: [
        { to: '/student/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
        { to: '/student/profile', label: 'My Profile', icon: <User className="h-4 w-4" /> },
        { to: '/student/course', label: 'My Course', icon: <BookOpen className="h-4 w-4" /> },
        { to: '/student/courses', label: 'Explore Courses', icon: <BookOpen className="h-4 w-4" /> },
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
        { to: '/student/connect-parent', label: 'Connect Parent', icon: <UserPlus className="h-4 w-4" /> },
        { to: '/student/notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
        { to: '/student/support', label: 'Feedback & Support', icon: <MessageSquare className="h-4 w-4" /> },
        { to: '/student/settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
      ],
    },
  ];

  const mainNavGroups: NavGroup[] = [
    {
      label: 'Admin Dashboard',
      items: [
        { to: '/office/reports', label: 'Owner Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, roles: ['admin'] },
        { to: '/admin/alerts', label: 'Alerts & Issues', icon: <Bell className="h-4 w-4" />, roles: ['admin'] },
        { to: '/admin/users', label: 'Staff & Users', icon: <Users className="h-4 w-4" />, roles: ['admin'] },
        { to: '/admin/reports', label: 'Financial & Ops Reports', icon: <BarChart3 className="h-4 w-4" />, roles: ['admin'] },
        { to: '/office/payroll', label: 'Staff & Instructor Payroll', icon: <Wallet className="h-4 w-4" />, roles: ['admin'] },
        { to: '/support/fleet', label: 'Fleet Overview', icon: <Car className="h-4 w-4" />, roles: ['admin'] },
        { to: '/support/licences', label: 'Licence Overview', icon: <FileCheck2 className="h-4 w-4" />, roles: ['admin'] },
        { to: '/admin/settings', label: 'Audit Log', icon: <Settings className="h-4 w-4" />, roles: ['admin'] },
      ],
    },
    {
      label: 'Fleet & Support',
      items: [
        { to: '/support/fleet', label: 'Fleet & Vehicles', icon: <Car className="h-4 w-4" />, roles: ['staff'] },
        { to: '/support/documents', label: 'Vehicle Documents', icon: <FileText className="h-4 w-4" />, roles: ['staff'] },
        { to: '/support/maintenance', label: 'Maintenance', icon: <Wrench className="h-4 w-4" />, roles: ['staff'] },
        { to: '/support/fuel', label: 'Fuel & Expenses', icon: <Fuel className="h-4 w-4" />, roles: ['staff'] },
        { to: '/support/breakdowns', label: 'Breakdowns', icon: <AlertTriangle className="h-4 w-4" />, roles: ['admin', 'staff', 'instructor'] },
        { to: '/support/fines', label: 'Traffic Fines', icon: <ShieldAlert className="h-4 w-4" />, roles: ['admin', 'staff', 'instructor'] },
      ],
    },
    {
      label: 'Licences & Testing',
      items: [
        { to: '/support/licences', label: 'Licence Management', icon: <FileCheck2 className="h-4 w-4" />, roles: ['staff', 'parent'] },
        { to: '/support/mock-test', label: 'Mock Tests & Readiness', icon: <ClipboardCheck className="h-4 w-4" />, roles: ['staff'] },
        { to: '/support/readiness', label: 'Theory Readiness', icon: <GraduationCap className="h-4 w-4" />, roles: ['instructor', 'parent'] },
      ],
    },
    {
      label: 'Notifications',
      items: [
        { to: '/support/notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
      ],
    },
    {
      label: 'Office & Billing',
      items: [
        { to: '/office/enquiries', label: 'Admissions & CRM', icon: <PhoneIncoming className="h-4 w-4" />, roles: ['staff'] },
        { to: '/office/students', label: 'Students & Docs', icon: <Users className="h-4 w-4" />, roles: ['staff', 'parent'] },
        { to: '/office/courses', label: 'Courses', icon: <BookOpen className="h-4 w-4" />, roles: ['staff'] },
        { to: '/office/enrollments', label: 'Enrollments', icon: <ClipboardList className="h-4 w-4" />, roles: ['staff'] },
        { to: '/office/billing', label: 'Billing & Payments', icon: <CreditCard className="h-4 w-4" />, roles: ['staff'] },
      ],
    },
    {
      label: 'Operations',
      items: [
        { to: '/operations/my-dashboard', label: 'My Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, roles: ['instructor'] },
        { to: '/operations/my-earnings', label: 'My Earnings & Payments', icon: <Wallet className="h-4 w-4" />, roles: ['instructor'] },
        { to: '/operations/calendar', label: 'Scheduled Bookings', icon: <CalendarDays className="h-4 w-4" />, roles: ['staff', 'instructor'] },
        { to: '/operations/instructors', label: 'Instructors & Shifts', icon: <Users className="h-4 w-4" />, roles: ['staff'] },
        { to: '/operations/instructor-log', label: 'Lesson Feedback', icon: <ClipboardCheck className="h-4 w-4" />, roles: ['staff', 'instructor'] },
        { to: '/operations/parent', label: 'Parent Portal', icon: <UserCheck className="h-4 w-4" />, roles: ['parent'] },
        { to: '/operations/parent-requests', label: 'Child Requests', icon: <UserPlus className="h-4 w-4" />, roles: ['parent'] },
        { to: '/operations/disruptions', label: 'Disruptions', icon: <AlertTriangle className="h-4 w-4" />, roles: ['staff'] },
        { to: '/operations/driver-lookup', label: 'Driver Lookup', icon: <Search className="h-4 w-4" />, roles: ['staff', 'instructor'] },
        { to: '/operations/profile', label: 'My Profile', icon: <User className="h-4 w-4" />, roles: ['instructor'] },
      ],
    },
  ];

  const navGroups = user?.role === 'learner' ? studentNavGroups : mainNavGroups;

  const renderNav = () => (
    <nav className="sidebar-scroll flex-1 overflow-y-auto px-3 py-4 space-y-5">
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
                  {(item.to === '/support/notifications' || item.to === '/student/notifications') && unreadCount > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                      {unreadCount}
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

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 dark:bg-navy-950">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-navy-900 text-white border-r border-navy-800">
        <div className="flex h-16 items-center gap-2.5 border-b border-navy-800 px-5">
          <img
            src="/firstgear-icon.png"
            alt="FirstGear"
            className="h-9 w-9 shrink-0 rounded-lg object-contain"
          />
          <div>
            <p className="text-sm font-bold leading-tight">FirstGear</p>
            <p className="text-[11px] text-navy-300">Driving School ERP</p>
          </div>
        </div>
        {renderNav()}
        <div className="border-t border-navy-800 p-3 flex items-center justify-between gap-2 text-xs text-navy-300">
          <div className="min-w-0">
            <p className="font-medium text-white truncate">{user?.name}</p>
            <p>{user ? ROLE_LABELS[user.role] : ''}</p>
          </div>
          <button
            onClick={logout}
            title="Sign out"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-navy-700 bg-navy-800/60 px-2.5 py-1.5 text-xs font-medium text-navy-100 hover:bg-rose-600 hover:border-rose-600 hover:text-white transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-navy-950/60" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-50 flex w-64 flex-col bg-navy-900 text-white">
            <div className="flex h-16 items-center justify-between border-b border-navy-800 px-4">
              <div className="flex items-center gap-2">
                <img
                  src="/firstgear-icon.png"
                  alt="FirstGear"
                  className="h-8 w-8 shrink-0 rounded-lg object-contain"
                />
                <span className="font-bold">FirstGear</span>
              </div>
              <button onClick={() => setSidebarOpen(false)} className="p-1 text-navy-300 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNav()}
            <div className="border-t border-navy-800 p-3 flex items-center justify-between gap-2 text-xs text-navy-300">
              <div className="min-w-0">
                <p className="font-medium text-white truncate">{user?.name}</p>
                <p>{user ? ROLE_LABELS[user.role] : ''}</p>
              </div>
              <button
                onClick={logout}
                title="Sign out"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-navy-700 bg-navy-800/60 px-2.5 py-1.5 text-xs font-medium text-navy-100 hover:bg-rose-600 hover:border-rose-600 hover:text-white transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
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
              <p className="text-sm font-semibold text-navy-900 dark:text-white">Pune Branch · FirstGear ERP</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Asia/Kolkata</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to={user?.role === 'learner' ? '/student/notifications' : '/support/notifications'}
              className="relative rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800"
              title="Notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadCount}
                </span>
              )}
            </Link>
            <button
              onClick={toggleTheme}
              className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800"
              title="Toggle light/dark mode"
            >
              {theme === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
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
