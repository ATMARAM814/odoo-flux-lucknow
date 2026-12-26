import React, { useEffect, useState } from 'react';
import { Save, Shield, UserCheck } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { labelize, studentApi } from '../studentApi';
import type { Learner } from '../../office/types';

export function StudentProfilePortalPage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';
  const [profile, setProfile] = useState<Learner | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState({
    email: '',
    address: '',
    pickupLocation: '',
    preferredTime: '',
    instructorPreference: 'any',
  });

  useEffect(() => {
    if (!learnerId) return;
    setLoading(true);
    studentApi
      .getProfile(learnerId)
      .then((p) => {
        setProfile(p);
        setForm({
          email: p.email || '',
          address: p.address || '',
          pickupLocation: p.pickupLocation || '',
          preferredTime: p.preferredTime || '',
          instructorPreference: p.instructorPreference || 'any',
        });
      })
      .catch((e: any) => setError(e.message))
      .finally(() => setLoading(false));
  }, [learnerId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!learnerId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await studentApi.updateProfile(learnerId, form);
      setProfile(updated);
      setNotice('Your contact & preference details have been updated.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="py-12 text-center text-sm text-slate-500">Loading profile...</div>;
  if (!profile) return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error || 'Profile not found.'}</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900 dark:text-white">My Profile</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Verified identity & licence fields are managed by the driving school office. You may update your contact and pickup preferences below.
        </p>
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Read-only verified info */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <div className="mb-4 flex items-center gap-2">
            <Shield className="h-4 w-4 text-teal-600" />
            <h2 className="text-sm font-semibold text-navy-900 dark:text-white">Verified Identity (Read-Only)</h2>
          </div>
          <dl className="divide-y divide-slate-100 text-sm dark:divide-navy-800">
            {[
              ['Permanent Learner ID', profile.id],
              ['Full Name', profile.name],
              ['Phone Number', profile.phone],
              ['Age', profile.age ?? '—'],
              ['Document Status', labelize(profile.documentStatus)],
              ['Learner’s Licence (LL)', profile.hasLl ? `Issued (${profile.llNumber || 'on file'})` : 'Not issued yet'],
              ['Existing Driving Licence', profile.hasDl ? `Yes (${profile.dlNumber || 'on file'})` : 'No'],
            ].map(([k, v]) => (
              <div key={String(k)} className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="font-semibold text-navy-900 dark:text-white">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-4 rounded-lg bg-slate-50 p-3 dark:bg-navy-800/50">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <UserCheck className="h-3.5 w-3.5 text-teal-600" />
              Linked Parent / Guardian
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {profile.guardianName
                ? `${profile.guardianName} (${profile.guardianPhone || '—'})`
                : 'No guardian linked.'}
              {profile.linkedParentUserIds.length > 0 && ` · Portal ID: ${profile.linkedParentUserIds.join(', ')}`}
            </p>
          </div>
        </div>

        {/* Editable personal preferences */}
        <form
          onSubmit={handleSave}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900 space-y-4"
        >
          <h2 className="text-sm font-semibold text-navy-900 dark:text-white">Contact & Lesson Preferences</h2>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Email Address</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Residential Address</label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Home Pickup Location</label>
            <input
              value={form.pickupLocation}
              onChange={(e) => setForm({ ...form, pickupLocation: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Preferred Lesson Time</label>
              <input
                value={form.preferredTime}
                onChange={(e) => setForm({ ...form, preferredTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Instructor Preference</label>
              <select
                value={form.instructorPreference}
                onChange={(e) => setForm({ ...form, instructorPreference: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
              >
                <option value="any">No Preference</option>
                <option value="woman">Woman Instructor</option>
                <option value="I02">Instructor I02</option>
                <option value="I03">Instructor I03</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>
    </div>
  );
}
