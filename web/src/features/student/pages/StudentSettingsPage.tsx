import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../../shared/auth';

export function StudentSettingsPage() {
  const { user, logout } = useAuth();
  const [lessonReminders, setLessonReminders] = useState(true);
  const [feeReminders, setFeeReminders] = useState(true);
  const [rtoReminders, setRtoReminders] = useState(true);
  const [saved, setSaved] = useState(false);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900 dark:text-white">Settings</h1>
        <p className="text-sm text-slate-500">Account overview and notification preferences.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <h2 className="mb-3 text-sm font-semibold text-navy-900 dark:text-white">Account Information</h2>
          <dl className="divide-y divide-slate-100 text-sm dark:divide-navy-800">
            <div className="flex justify-between py-2"><dt className="text-slate-500">Name</dt><dd className="font-semibold">{user?.name}</dd></div>
            <div className="flex justify-between py-2"><dt className="text-slate-500">Email</dt><dd className="font-semibold">{user?.email}</dd></div>
            <div className="flex justify-between py-2"><dt className="text-slate-500">Role</dt><dd className="font-semibold capitalize">{user?.role}</dd></div>
            <div className="flex justify-between py-2"><dt className="text-slate-500">Learner ID</dt><dd className="font-semibold">{user?.learnerId || '—'}</dd></div>
          </dl>
          <button
            onClick={logout}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <h2 className="mb-3 text-sm font-semibold text-navy-900 dark:text-white">Notification Preferences</h2>
          <div className="space-y-3 text-sm">
            {[
              ['Upcoming lesson reminders', lessonReminders, setLessonReminders],
              ['Pending fee reminders', feeReminders, setFeeReminders],
              ['LL expiry & RTO test reminders', rtoReminders, setRtoReminders],
            ].map(([label, val, setter]: any) => (
              <label key={label} className="flex items-center justify-between">
                <span className="text-slate-700 dark:text-slate-200">{label}</span>
                <input
                  type="checkbox"
                  checked={val}
                  onChange={(e) => {
                    setter(e.target.checked);
                    setSaved(false);
                  }}
                  className="h-4 w-4 accent-teal-600"
                />
              </label>
            ))}
          </div>
          <button
            onClick={() => setSaved(true)}
            className="mt-4 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            Save Preferences
          </button>
          {saved && <p className="mt-2 text-xs text-emerald-600">Preferences saved.</p>}
        </div>
      </div>
    </div>
  );
}
