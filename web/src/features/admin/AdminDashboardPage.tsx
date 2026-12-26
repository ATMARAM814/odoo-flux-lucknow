import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Car,
  CheckCircle2,
  Download,
  FileText,
  IndianRupee,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  TrendingUp,
  UserCog,
  Users,
  Wrench,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../../shared/api';
import { useAuth } from '../../shared/auth';
import { ROLE_LABELS, UserRole, formatDate, formatDateTime, formatPaise } from '../../shared/types';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Select,
  StatCard,
} from '../../shared/components/ui';
import { useToast } from '../../shared/components/Toast';

type TabKey = 'overview' | 'alerts' | 'staff' | 'reports' | 'settings';

interface OverviewData {
  kpis: {
    totalLearners: number;
    activeEnrollments: number;
    totalBilledPaise: number;
    totalCollectedPaise: number;
    totalOutstandingPaise: number;
    totalExpensesPaise: number;
    totalFuelPaise: number;
    totalMaintenancePaise: number;
    lessonCompletionRate: number;
    completedLessons: number;
    totalLessons: number;
    firstAttemptPassRate: number;
    firstAttemptCount: number;
    vehicleUtilisationPct: number;
    instructorUtilisationPct: number;
    totalVehicles: number;
    totalInstructors: number;
  };
  trends: {
    monthlyFinancials: Array<{ month: string; incomePaise: number; expensePaise: number }>;
    admissions: Array<{ month: string; count: number }>;
    courseRevenue: Array<{ course: string; enrollments: number; revenuePaise: number }>;
  };
  alerts: {
    maintenanceDue: Array<{ id: string; label: string; dueDate: string }>;
    unavailableVehicles: Array<{ id: string; label: string; status: string }>;
    expiringDocs: Array<{ id: string; vehicleId: string; title: string; expiryDate: string; expired: boolean }>;
    pendingLicences: Array<{ learnerId: string; stage: string; llNumber: string | null }>;
    unresolvedBreakdowns: Array<{ id: string; vehicleId: string; location: string; severity: string; reportedBy: string; reportedAt: string; repairStatus: string }>;
    unreadNotifications: number;
  };
  reports: {
    outstandingFees: Array<{ invoiceId: string; learnerId: string; learnerName: string; totalPaise: number; paidPaise: number; duePaise: number; status: string }>;
    vehicleUtilisation: Array<{ id: string; name: string; type: string; status: string; lessonCount: number; fuelPaise: number; maintenancePaise: number; breakdowns: number }>;
    instructorPerformance: Array<{ id: string; name: string; status: string; hourlyRatePaise: number; totalLessons: number; completedLessons: number; taughtHours: number; estimatedPayPaise: number }>;
  };
  settings: Array<{ key: string; value: string; description: string | null }>;
  auditLogs: Array<{ source: string; message: string; at: string }>;
}

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  phone: string | null;
  learnerId: string | null;
  instructorId: string | null;
  createdAt: string | null;
}

const TABS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'overview', label: 'Trends & Overview', icon: TrendingUp },
  { key: 'alerts', label: 'Alerts & Issues', icon: Bell },
  { key: 'staff', label: 'Staff & Users', icon: UserCog },
  { key: 'reports', label: 'Financial & Ops Reports', icon: BarChart3 },
  { key: 'settings', label: 'Settings & Audit Log', icon: Settings },
];

export function AdminDashboardPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<TabKey>('overview');
  const [data, setData] = useState<OverviewData | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Staff modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [savingUser, setSavingUser] = useState(false);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'staff' as UserRole,
    phone: '',
    instructorId: '',
  });

  // Settings drafts
  const [settingDrafts, setSettingDrafts] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, uList] = await Promise.all([
        apiRequest<OverviewData>('/support/admin/overview'),
        apiRequest<AdminUser[]>('/support/admin/users'),
      ]);
      setData(ov);
      setUsers(uList);
      const drafts: Record<string, string> = {};
      for (const s of ov.settings) drafts[s.key] = s.value;
      setSettingDrafts(drafts);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load admin dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      await apiRequest('/support/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: userForm.name.trim(),
          email: userForm.email.trim(),
          password: userForm.password,
          role: userForm.role,
          phone: userForm.phone.trim() || null,
          instructorId: userForm.role === 'instructor' && userForm.instructorId.trim() ? userForm.instructorId.trim() : null,
        }),
      });
      toast.push('Account created in Supabase', 'success');
      setUserModalOpen(false);
      setUserForm({ name: '', email: '', password: '', role: 'staff', phone: '', instructorId: '' });
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to create account', 'error');
    } finally {
      setSavingUser(false);
    }
  };

  const handleRoleChange = async (id: string, role: UserRole) => {
    try {
      await apiRequest(`/support/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      toast.push(`Updated role to ${ROLE_LABELS[role]}`, 'success');
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to update role', 'error');
    }
  };

  const handleDeleteUser = async (u: AdminUser) => {
    try {
      await apiRequest(`/support/admin/users/${u.id}`, { method: 'DELETE' });
      toast.push(`Removed account ${u.email}`, 'success');
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to delete user', 'error');
    }
  };

  const handleSaveSettings = async () => {
    try {
      await apiRequest('/support/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ settings: settingDrafts }),
      });
      toast.push('School settings saved', 'success');
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to save settings', 'error');
    }
  };

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Vehicle', 'Name', 'Type', 'Status', 'Lessons', 'Fuel (INR)', 'Maintenance (INR)', 'Breakdowns'],
      ...data.reports.vehicleUtilisation.map((v) => [
        v.id, v.name, v.type, v.status, String(v.lessonCount),
        (v.fuelPaise / 100).toFixed(2), (v.maintenancePaise / 100).toFixed(2), String(v.breakdowns),
      ]),
    ];
    const csv = rows.map((r) => r.map((x) => `"${x.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `firstgear_fleet_ops_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const alertCount = data
    ? data.alerts.maintenanceDue.length +
      data.alerts.unavailableVehicles.length +
      data.alerts.expiringDocs.length +
      data.alerts.unresolvedBreakdowns.length
    : 0;

  return (
    <div>
      <PageHeader
        title="Admin Dashboard"
        subtitle="Real-time school trends, alerts, staff management, financial & operational reports, and audit oversight"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={load}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            {data && (
              <Button variant="outline" onClick={exportCsv}>
                <Download className="h-4 w-4" /> Export CSV
              </Button>
            )}
          </div>
        }
      />

      {/* Section tabs */}
      <div className="mb-5 flex flex-wrap gap-1.5 rounded-xl border border-slate-200 dark:border-navy-800 bg-white dark:bg-navy-900 p-1.5 shadow-sm">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              tab === key
                ? 'bg-teal-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
            {key === 'alerts' && alertCount > 0 && (
              <span className="ml-1 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                {alertCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading || !data ? (
        <LoadingState label="Loading live school analytics from Supabase..." />
      ) : (
        <>
          {/* 1. TRENDS & OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatCard label="Admissions" value={data.kpis.totalLearners} sub={`${data.kpis.activeEnrollments} active enrollments`} icon={<Users className="h-5 w-5" />} tone="navy" />
                <StatCard label="Revenue Collected" value={formatPaise(data.kpis.totalCollectedPaise)} sub={`Billed ${formatPaise(data.kpis.totalBilledPaise)}`} icon={<IndianRupee className="h-5 w-5" />} tone="emerald" />
                <StatCard label="Outstanding Dues" value={formatPaise(data.kpis.totalOutstandingPaise)} sub={`Expenses ${formatPaise(data.kpis.totalExpensesPaise)}`} icon={<AlertTriangle className="h-5 w-5" />} tone="amber" />
                <StatCard label="Lesson Completion" value={`${data.kpis.lessonCompletionRate}%`} sub={`${data.kpis.completedLessons}/${data.kpis.totalLessons} completed`} icon={<CheckCircle2 className="h-5 w-5" />} tone="teal" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <StatCard label="Vehicle Utilisation" value={`${data.kpis.vehicleUtilisationPct}%`} sub={`${data.kpis.totalVehicles} total fleet vehicles`} icon={<Car className="h-5 w-5" />} tone="teal" />
                <StatCard label="Instructor Utilisation" value={`${data.kpis.instructorUtilisationPct}%`} sub={`${data.kpis.totalInstructors} active instructors`} icon={<Activity className="h-5 w-5" />} tone="navy" />
                <StatCard label="1st-Try Pass Rate" value={`${data.kpis.firstAttemptPassRate}%`} sub={`${data.kpis.firstAttemptCount} first attempts recorded`} icon={<TrendingUp className="h-5 w-5" />} tone="emerald" />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card className="p-4">
                  <h3 className="text-sm font-semibold text-navy-900 dark:text-white mb-3">Revenue vs. Expenses (₹)</h3>
                  {data.trends.monthlyFinancials.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-500">No financial transactions yet.</p>
                  ) : (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.trends.monthlyFinancials.map((m) => ({ month: m.month, Income: m.incomePaise / 100, Expenses: m.expensePaise / 100 }))}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="month" fontSize={12} />
                          <YAxis fontSize={12} />
                          <Tooltip />
                          <Legend />
                          <Bar dataKey="Income" fill="#0ea19e" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="Expenses" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </Card>

                <Card className="p-4">
                  <h3 className="text-sm font-semibold text-navy-900 dark:text-white mb-3">Learner Admissions Trend</h3>
                  {data.trends.admissions.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-500">No admission records yet.</p>
                  ) : (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={data.trends.admissions}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="month" fontSize={12} />
                          <YAxis fontSize={12} allowDecimals={false} />
                          <Tooltip />
                          <Line type="monotone" dataKey="count" stroke="#1f365f" strokeWidth={2.5} name="Admissions" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </Card>
              </div>
            </div>
          )}

          {/* 2. SCHOOL-WIDE ALERTS & ISSUES */}
          {tab === 'alerts' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold flex items-center gap-2 text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="h-4 w-4" /> Unresolved Breakdowns ({data.alerts.unresolvedBreakdowns.length})
                  </h3>
                  <Link to="/support/breakdowns" className="text-xs font-medium text-teal-600 hover:underline">Open →</Link>
                </div>
                {data.alerts.unresolvedBreakdowns.length === 0 ? (
                  <p className="text-xs text-slate-500">No unresolved breakdowns.</p>
                ) : (
                  data.alerts.unresolvedBreakdowns.map((b) => (
                    <div key={b.id} className="rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 p-3 text-xs">
                      <p className="font-semibold">{b.vehicleId} · {b.location} <Badge tone="rose">{b.severity}</Badge></p>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">Reported by {b.reportedBy} · {formatDateTime(b.reportedAt)}</p>
                    </div>
                  ))
                )}
              </Card>

              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold flex items-center gap-2 text-amber-700 dark:text-amber-300">
                    <Wrench className="h-4 w-4" /> Vehicles Due for Maintenance ({data.alerts.maintenanceDue.length})
                  </h3>
                  <Link to="/support/maintenance" className="text-xs font-medium text-teal-600 hover:underline">Open →</Link>
                </div>
                {data.alerts.maintenanceDue.length === 0 ? (
                  <p className="text-xs text-slate-500">All vehicles are within service schedule.</p>
                ) : (
                  data.alerts.maintenanceDue.map((m) => (
                    <div key={m.id} className="flex items-center justify-between rounded-lg border border-amber-200 dark:border-amber-900/50 p-2.5 text-xs">
                      <span className="font-medium">{m.label}</span>
                      <Badge tone="amber">Due {formatDate(m.dueDate)}</Badge>
                    </div>
                  ))
                )}
              </Card>

              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <Car className="h-4 w-4 text-navy-700 dark:text-navy-300" /> Currently Unavailable Vehicles ({data.alerts.unavailableVehicles.length})
                  </h3>
                  <Link to="/support/fleet" className="text-xs font-medium text-teal-600 hover:underline">Open →</Link>
                </div>
                {data.alerts.unavailableVehicles.length === 0 ? (
                  <p className="text-xs text-slate-500">All vehicles are available.</p>
                ) : (
                  <div className="space-y-2">
                    {data.alerts.unavailableVehicles.map((v) => (
                      <div key={v.id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-navy-800 p-2.5 text-xs">
                        <span className="font-medium">{v.label}</span>
                        <Badge tone={v.status === 'breakdown' ? 'rose' : 'amber'}>{v.status.replace('_', ' ')}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <FileText className="h-4 w-4 text-teal-600" /> Expiring Vehicle Documents ({data.alerts.expiringDocs.length})
                  </h3>
                  <Link to="/support/documents" className="text-xs font-medium text-teal-600 hover:underline">Open →</Link>
                </div>
                {data.alerts.expiringDocs.length === 0 ? (
                  <p className="text-xs text-slate-500">No documents expiring within 30 days.</p>
                ) : (
                  <div className="space-y-2">
                    {data.alerts.expiringDocs.map((d) => (
                      <div key={d.id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-navy-800 p-2.5 text-xs">
                        <span><b>{d.vehicleId}</b> · {d.title}</span>
                        <Badge tone={d.expired ? 'rose' : 'amber'}>{d.expired ? 'Expired' : formatDate(d.expiryDate)}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-4 space-y-3 lg:col-span-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Pending Licence Activities ({data.alerts.pendingLicences.length})</h3>
                  <Link to="/support/licences" className="text-xs font-medium text-teal-600 hover:underline">Open Licence Tracker →</Link>
                </div>
                {data.alerts.pendingLicences.length === 0 ? (
                  <p className="text-xs text-slate-500">No pending licence cases.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {data.alerts.pendingLicences.map((l) => (
                      <Badge key={l.learnerId} tone="navy">{l.learnerId} · {l.stage.replace(/_/g, ' ')}</Badge>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* 3. STAFF & USER MANAGEMENT */}
          {tab === 'staff' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Manage all user accounts stored in Supabase <code>core_users</code> ({users.length} total).
                </p>
                <Button onClick={() => setUserModalOpen(true)}>
                  <Plus className="h-4 w-4" /> Create Account
                </Button>
              </div>
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3 text-left">Name</th>
                        <th className="px-4 py-3 text-left">Email</th>
                        <th className="px-4 py-3 text-left">Role</th>
                        <th className="px-4 py-3 text-left">Linked ID</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="px-4 py-3 font-medium text-navy-900 dark:text-white">{u.name}</td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{u.email}</td>
                          <td className="px-4 py-3">
                            <select
                              value={u.role}
                              onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                              className="rounded-md border border-slate-300 dark:border-navy-700 bg-white dark:bg-navy-950 px-2 py-1 text-xs"
                            >
                              {(['admin', 'staff', 'instructor', 'learner', 'parent', 'mechanic'] as UserRole[]).map((r) => (
                                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">{u.instructorId || u.learnerId || '—'}</td>
                          <td className="px-4 py-3 text-right">
                            {u.id !== currentUser?.userId && (
                              <Button size="sm" variant="ghost" onClick={() => handleDeleteUser(u)} title="Remove account">
                                <Trash2 className="h-4 w-4 text-rose-600" />
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* 4. FINANCIAL & OPERATIONAL REPORTS */}
          {tab === 'reports' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card className="p-4">
                  <h3 className="text-sm font-semibold mb-3">Course-wise Revenue</h3>
                  {data.trends.courseRevenue.length === 0 ? (
                    <p className="text-xs text-slate-500">No enrollments yet.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {data.trends.courseRevenue.map((c) => (
                        <div key={c.course} className="flex items-center justify-between border-b last:border-0 border-slate-100 dark:border-navy-800 py-2">
                          <span className="font-medium">{c.course} ({c.enrollments} learners)</span>
                          <span className="font-bold tabular-nums">{formatPaise(c.revenuePaise)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="p-4">
                  <h3 className="text-sm font-semibold mb-3">Outstanding Fees ({data.reports.outstandingFees.length})</h3>
                  {data.reports.outstandingFees.length === 0 ? (
                    <p className="text-xs text-slate-500">All invoices are settled.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {data.reports.outstandingFees.map((o) => (
                        <div key={o.invoiceId} className="flex items-center justify-between border-b last:border-0 border-slate-100 dark:border-navy-800 py-2">
                          <span><b>{o.learnerName}</b> ({o.invoiceId})</span>
                          <Badge tone="amber">Due {formatPaise(o.duePaise)}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              <Card className="overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-800">
                  <h3 className="text-sm font-semibold">Vehicle Utilisation & Running Costs</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-navy-800/60 uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 text-left">Vehicle</th>
                        <th className="px-4 py-2.5 text-left">Status</th>
                        <th className="px-4 py-2.5 text-right">Lessons</th>
                        <th className="px-4 py-2.5 text-right">Fuel</th>
                        <th className="px-4 py-2.5 text-right">Maintenance</th>
                        <th className="px-4 py-2.5 text-right">Breakdowns</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                      {data.reports.vehicleUtilisation.map((v) => (
                        <tr key={v.id}>
                          <td className="px-4 py-2.5 font-medium">{v.id} · {v.name}</td>
                          <td className="px-4 py-2.5"><Badge tone={v.status === 'available' ? 'emerald' : v.status === 'breakdown' ? 'rose' : 'amber'}>{v.status.replace('_', ' ')}</Badge></td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{v.lessonCount}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatPaise(v.fuelPaise)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatPaise(v.maintenancePaise)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{v.breakdowns}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card className="overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-800">
                  <h3 className="text-sm font-semibold">Instructor Performance</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-navy-800/60 uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 text-left">Instructor</th>
                        <th className="px-4 py-2.5 text-right">Total Lessons</th>
                        <th className="px-4 py-2.5 text-right">Completed</th>
                        <th className="px-4 py-2.5 text-right">Taught Hrs</th>
                        <th className="px-4 py-2.5 text-right">Est. Pay</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                      {data.reports.instructorPerformance.map((i) => (
                        <tr key={i.id}>
                          <td className="px-4 py-2.5 font-medium">{i.id} · {i.name}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{i.totalLessons}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{i.completedLessons}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{i.taughtHours}h</td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatPaise(i.estimatedPayPaise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* 5. SETTINGS & AUDIT LOG */}
          {tab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card className="p-5 space-y-4">
                <h3 className="text-sm font-semibold">School Configuration</h3>
                {data.settings.map((s) => (
                  <div key={s.key} className="space-y-1">
                    <Input
                      label={s.key.replace(/_/g, ' ')}
                      value={settingDrafts[s.key] ?? s.value}
                      onChange={(e) => setSettingDrafts((prev) => ({ ...prev, [s.key]: e.target.value }))}
                    />
                    {s.description && <p className="text-[11px] text-slate-500">{s.description}</p>}
                  </div>
                ))}
                <div className="flex justify-between items-center pt-2">
                  <Link to="/office" className="text-xs font-medium text-teal-600 hover:underline">
                    Manage Courses & Fees in Office →
                  </Link>
                  <Button onClick={handleSaveSettings}>Save Settings</Button>
                </div>
              </Card>

              <Card className="p-5 space-y-3">
                <h3 className="text-sm font-semibold">Recent Audit Activity ({data.auditLogs.length})</h3>
                {data.auditLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">No recent audit events recorded.</p>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {data.auditLogs.map((log, idx) => (
                      <div key={idx} className="rounded-lg border border-slate-200 dark:border-navy-800 p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <Badge tone="navy">{log.source}</Badge>
                          <span className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(log.at)}</span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-300">{log.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}
        </>
      )}

      {/* Create User Modal */}
      <Modal open={userModalOpen} title="Create Staff or User Account" onClose={() => setUserModalOpen(false)}>
        <form onSubmit={handleCreateUser} className="space-y-3">
          <Input label="Full Name" value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} required />
          <Input label="Email" type="email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} required />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Role" value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value as UserRole })}>
              {(['staff', 'instructor', 'mechanic', 'admin', 'learner', 'parent'] as UserRole[]).map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </Select>
            <Input label="Phone (optional)" value={userForm.phone} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} />
          </div>
          {userForm.role === 'instructor' && (
            <Input label="Instructor ID (optional)" placeholder="e.g. I03" value={userForm.instructorId} onChange={(e) => setUserForm({ ...userForm, instructorId: e.target.value })} />
          )}
          <Input label="Temporary Password (min 6 chars)" type="password" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} required />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setUserModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={savingUser}>Create Account</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
