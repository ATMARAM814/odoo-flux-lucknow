import React, { useEffect, useState } from 'react';
import { Save, Search, Send, Shield, UserCheck } from 'lucide-react';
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

  const [parentQuery, setParentQuery] = useState('');
  const [parentResults, setParentResults] = useState<{ userId: string; name: string; email: string; phone?: string | null }[]>([]);
  const [searchingParents, setSearchingParents] = useState(false);
  const [hasSearchedParents, setHasSearchedParents] = useState(false);
  const [relationship, setRelationship] = useState('Guardian');
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [parentLinks, setParentLinks] = useState<{
    id: string;
    parentUserId: string;
    parentName: string;
    parentPhone?: string | null;
    relationshipLabel: string;
    verified: boolean;
  }[]>([]);

  const [form, setForm] = useState({
    email: '',
    address: '',
    pickupLocation: '',
    preferredTime: '',
    instructorPreference: 'any',
  });

  const loadLinks = () => {
    studentApi.listParentLinks().then(setParentLinks).catch(() => {});
  };

  useEffect(() => {
    if (!learnerId) return;
    setLoading(true);
    Promise.allSettled([studentApi.getProfile(learnerId), studentApi.listParentLinks()])
      .then(([profRes, linksRes]) => {
        if (profRes.status === 'fulfilled') {
          const p = profRes.value;
          setProfile(p);
          setForm({
            email: p.email || '',
            address: p.address || '',
            pickupLocation: p.pickupLocation || '',
            preferredTime: p.preferredTime || '',
            instructorPreference: p.instructorPreference || 'any',
          });
        } else {
          setError((profRes.reason as any)?.message || 'Failed to load profile');
        }
        if (linksRes.status === 'fulfilled') {
          setParentLinks(linksRes.value);
        }
      })
      .finally(() => setLoading(false));
  }, [learnerId]);

  const handleSearchParents = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSearchingParents(true);
    setError(null);
    try {
      const rows = await studentApi.searchParents(parentQuery.trim());
      setParentResults(rows);
      setHasSearchedParents(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSearchingParents(false);
    }
  };

  const handleSendParentRequest = async (parentUserId: string, parentName: string) => {
    setSendingTo(parentUserId);
    setError(null);
    setNotice(null);
    try {
      await studentApi.sendParentLinkRequest(parentUserId, relationship);
      setNotice(`Connection request sent to ${parentName}. They can now accept it from their Parent Portal.`);
      loadLinks();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSendingTo(null);
    }
  };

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

          <div className="mt-4 rounded-lg bg-slate-50 p-3.5 dark:bg-navy-800/50 space-y-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <UserCheck className="h-3.5 w-3.5 text-teal-600" />
              Linked Parent / Guardian
            </p>

            {parentLinks.length > 0 ? (
              <div className="space-y-2">
                {parentLinks.map((pl) => (
                  <div
                    key={pl.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs dark:border-navy-700 dark:bg-navy-900"
                  >
                    <div>
                      <p className="font-semibold text-navy-900 dark:text-white">
                        {pl.parentName} <span className="font-normal text-slate-500">({pl.relationshipLabel})</span>
                      </p>
                      <p className="text-[11px] text-slate-500">{pl.parentPhone || pl.parentUserId}</p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        pl.verified
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                      }`}
                    >
                      {pl.verified ? 'Connected' : 'Pending Approval'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {profile.guardianName
                  ? `${profile.guardianName} (${profile.guardianPhone || '—'})`
                  : 'No parent account connected yet. Search your registered parent below to send a request.'}
              </p>
            )}

            <div className="border-t border-slate-200 pt-3 dark:border-navy-700">
              <p className="mb-2 text-xs font-semibold text-navy-900 dark:text-white">Connect a Registered Parent</p>
              <form onSubmit={handleSearchParents} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={parentQuery}
                  onChange={(e) => setParentQuery(e.target.value)}
                  placeholder="Search parent by name, email, or phone..."
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-900"
                />
                <select
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-900"
                >
                  <option value="Father">Father</option>
                  <option value="Mother">Mother</option>
                  <option value="Guardian">Guardian</option>
                </select>
                <button
                  type="submit"
                  disabled={searchingParents}
                  className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-700"
                >
                  <Search className="h-3.5 w-3.5" />
                  {searchingParents ? 'Searching...' : 'Search'}
                </button>
              </form>

              {hasSearchedParents && (
                <div className="mt-2.5 space-y-1.5">
                  {parentResults.length === 0 ? (
                    <p className="text-xs text-slate-500">No registered parent account matched &ldquo;{parentQuery}&rdquo;.</p>
                  ) : (
                    parentResults.map((pr) => {
                      const existing = parentLinks.find((pl) => pl.parentUserId === pr.userId);
                      return (
                        <div
                          key={pr.userId}
                          className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs dark:border-navy-700 dark:bg-navy-900"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-navy-900 dark:text-white">{pr.name}</p>
                            <p className="truncate text-[11px] text-slate-500">
                              {pr.email}{pr.phone ? ` · ${pr.phone}` : ''}
                            </p>
                          </div>
                          {existing ? (
                            <span className="shrink-0 text-[11px] font-semibold text-slate-500">
                              {existing.verified ? 'Connected' : 'Request Sent'}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={sendingTo === pr.userId}
                              onClick={() => handleSendParentRequest(pr.userId, pr.name)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-teal-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                            >
                              <Send className="h-3 w-3" />
                              {sendingTo === pr.userId ? 'Sending...' : 'Send Request'}
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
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
