import React, { useEffect, useState } from 'react';
import { Search, Send, Trash2, UserCheck } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { studentApi } from '../studentApi';

interface ParentSearchItem {
  userId: string;
  name: string;
  email: string;
  phone?: string | null;
}

interface ParentLinkItem {
  id: string;
  parentUserId: string;
  parentName: string;
  parentPhone?: string | null;
  relationshipLabel: string;
  verified: boolean;
}

export function StudentConnectParentPage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';

  const [parentQuery, setParentQuery] = useState('');
  const [parentResults, setParentResults] = useState<ParentSearchItem[]>([]);
  const [searchingParents, setSearchingParents] = useState(false);
  const [relationship, setRelationship] = useState('Guardian');
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [parentLinks, setParentLinks] = useState<ParentLinkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadLinksAndParents = async (q = '') => {
    try {
      const [links, parents] = await Promise.all([
        studentApi.listParentLinks(),
        studentApi.searchParents(q),
      ]);
      setParentLinks(links);
      setParentResults(parents);
    } catch (err: any) {
      setError(err.message || 'Failed to load parent directory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!learnerId) return;
    setLoading(true);
    loadLinksAndParents('');
  }, [learnerId]);

  const handleSearchParents = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchingParents(true);
    setError(null);
    try {
      const rows = await studentApi.searchParents(parentQuery.trim());
      setParentResults(rows);
    } catch (err: any) {
      setError(err.message || 'Search failed');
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
      setNotice(`Connection request sent to ${parentName}. They can accept it from their Child Requests page.`);
      const links = await studentApi.listParentLinks();
      setParentLinks(links);
    } catch (err: any) {
      setError(err.message || 'Failed to send request');
    } finally {
      setSendingTo(null);
    }
  };

  const handleRemoveParent = async (link: ParentLinkItem) => {
    setRemovingId(link.id);
    setError(null);
    setNotice(null);
    try {
      await studentApi.removeParentLink(link.id);
      setNotice(`Removed ${link.parentName}. They can no longer view your progress or documents.`);
      setParentLinks((prev) => prev.filter((item) => item.id !== link.id));
    } catch (err: any) {
      setError(err.message || 'Failed to remove parent');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900 dark:text-white">Connect Parent Account</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Search for your registered parent by name, email, or phone and send a request so they can track your progress.
        </p>
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900 space-y-4">
          <h2 className="text-sm font-semibold text-navy-900 dark:text-white">Find Registered Parent</h2>
          <form onSubmit={handleSearchParents} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={parentQuery}
              onChange={(e) => setParentQuery(e.target.value)}
              placeholder="Search parent by name, email, or phone..."
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
            <select
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            >
              <option value="Father">Father</option>
              <option value="Mother">Mother</option>
              <option value="Guardian">Guardian</option>
            </select>
            <button
              type="submit"
              disabled={searchingParents}
              className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-700"
            >
              <Search className="h-4 w-4" />
              {searchingParents ? 'Searching...' : 'Search'}
            </button>
          </form>

          {loading ? (
            <p className="text-xs text-slate-500">Loading registered parents...</p>
          ) : parentResults.length === 0 ? (
            <p className="text-xs text-slate-500">
              {parentQuery.trim()
                ? `No registered parent account matched "${parentQuery.trim()}".`
                : 'No registered parent accounts found yet. Ask your parent to create a Parent account first.'}
            </p>
          ) : (
            <div className="space-y-2">
              {parentResults.map((pr) => {
                const existing = parentLinks.find((pl) => pl.parentUserId === pr.userId);
                return (
                  <div
                    key={pr.userId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-800/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-navy-900 dark:text-white">{pr.name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {pr.email}{pr.phone ? ` · ${pr.phone}` : ''}
                      </p>
                    </div>
                    {existing ? (
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          existing.verified
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                        }`}
                      >
                        {existing.verified ? 'Connected' : 'Request Sent'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={sendingTo === pr.userId}
                        onClick={() => handleSendParentRequest(pr.userId, pr.name)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {sendingTo === pr.userId ? 'Sending...' : 'Send Request'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900 space-y-4">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-teal-600" />
            <h2 className="text-sm font-semibold text-navy-900 dark:text-white">Connected &amp; Pending Parents</h2>
          </div>

          {parentLinks.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No parent requests sent yet. Search and send a request on the left.
            </p>
          ) : (
            <div className="space-y-2.5">
              {parentLinks.map((pl) => (
                <div
                  key={pl.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm dark:border-navy-700"
                >
                  <div>
                    <p className="font-semibold text-navy-900 dark:text-white">
                      {pl.parentName} <span className="text-xs font-normal text-slate-500">({pl.relationshipLabel})</span>
                    </p>
                    <p className="text-xs text-slate-500">{pl.parentPhone || pl.parentUserId}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        pl.verified
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                      }`}
                    >
                      {pl.verified ? 'Connected' : 'Pending Approval'}
                    </span>
                    <button
                      type="button"
                      disabled={removingId === pl.id}
                      onClick={() => handleRemoveParent(pl)}
                      title="Remove parent access"
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {removingId === pl.id ? 'Removing...' : 'Remove'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
