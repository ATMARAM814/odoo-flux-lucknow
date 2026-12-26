import React, { useEffect, useState } from 'react';
import { FileCheck2, AlertCircle } from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDate, formatPaise } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, Input, LoadingState, Modal, PageHeader, Select } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface LicenceCase {
  id: string;
  learnerId: string;
  learnerName: string;
  documentStatus: string;
  pendingBalancePaise: number;
  stage: string;
  isExistingLlHolder: boolean;
  llNumber: string | null;
  llIssueDate: string | null;
  earliestTestDate: string | null;
  effectiveExpiryDate: string | null;
  eligibilityState: string;
  rtoReference: string | null;
  practisedVehicleId: string | null;
  nextTestDate: string | null;
  attemptCount: number;
}

const STAGES = [
  'documents_pending',
  'documents_collected',
  'll_application',
  'll_test_scheduled',
  'll_issued',
  'waiting_period',
  'eligible_for_test',
  'driving_test_scheduled',
  'driving_test_passed',
  'driving_test_failed',
  'permanent_licence_issued',
];

export function LicencesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [cases, setCases] = useState<LicenceCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<LicenceCase | null>(null);
  const [form, setForm] = useState({ stage: '', llNumber: '', llIssueDate: '', llRecordedExpiryDate: '', rtoReference: '' });

  const canManage = user?.role === 'admin' || user?.role === 'staff';

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setCases(await apiRequest<LicenceCase[]>('/support/licences'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load licence cases');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openEdit = (c: LicenceCase) => {
    setEditing(c);
    setForm({
      stage: c.stage,
      llNumber: c.llNumber || '',
      llIssueDate: c.llIssueDate || '',
      llRecordedExpiryDate: '',
      rtoReference: c.rtoReference || '',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiRequest(`/support/licences/${editing.learnerId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stage: form.stage,
          llNumber: form.llNumber || null,
          llIssueDate: form.llIssueDate || null,
          llRecordedExpiryDate: form.llRecordedExpiryDate || null,
          rtoReference: form.rtoReference || null,
        }),
      });
      toast.push(`Updated licence case for ${editing.learnerId}`, 'success');
      setEditing(null);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to update', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Driving Licence Tracker"
        subtitle="Assisting with LL → RTO driving test workflow (30-day waiting period · 6-calendar-month expiry). Does not issue government licences."
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading ? (
        <LoadingState />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {cases.map((c) => (
            <Card key={c.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <FileCheck2 className="h-5 w-5 text-teal-600" />
                    <h3 className="text-base font-bold text-navy-900 dark:text-white">
                      {c.learnerId} · {c.learnerName}
                    </h3>
                    <Badge tone="navy">{c.stage.replace(/_/g, ' ')}</Badge>
                    <Badge tone={c.eligibilityState === 'eligible' ? 'emerald' : c.eligibilityState === 'expired' ? 'rose' : 'amber'}>
                      {c.eligibilityState.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Office Docs: <b className="capitalize">{c.documentStatus}</b> · Practised Vehicle: <b>{c.practisedVehicleId || 'TBD'}</b> · Attempts: <b>{c.attemptCount}</b>
                  </p>
                </div>
                {canManage && <Button size="sm" variant="outline" onClick={() => openEdit(c)}>Update Stage</Button>}
              </div>

              {c.pendingBalancePaise > 0 && (
                <div className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>Pending balance in Office module: <b>{formatPaise(c.pendingBalancePaise)}</b> due before driving test.</span>
                </div>
              )}

              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg bg-slate-50 dark:bg-navy-800/50 p-3">
                  <p className="text-slate-500">LL Number</p>
                  <p className="font-semibold mt-0.5 tabular-nums">{c.llNumber || 'Not issued'}</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-navy-800/50 p-3">
                  <p className="text-slate-500">LL Issued</p>
                  <p className="font-semibold mt-0.5 tabular-nums">{formatDate(c.llIssueDate)}</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-navy-800/50 p-3">
                  <p className="text-slate-500">Earliest Test (+30d)</p>
                  <p className="font-semibold mt-0.5 tabular-nums">{formatDate(c.earliestTestDate)}</p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-navy-800/50 p-3">
                  <p className="text-slate-500">Effective Expiry</p>
                  <p className="font-semibold mt-0.5 tabular-nums">{formatDate(c.effectiveExpiryDate)}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={Boolean(editing)} title={`Update Licence Case · ${editing?.learnerId || ''}`} onClose={() => setEditing(null)}>
        <form onSubmit={handleSave} className="space-y-3">
          <Select label="Workflow Stage" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
            {STAGES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
          </Select>
          <Input label="Learner's Licence Number" value={form.llNumber} onChange={(e) => setForm({ ...form, llNumber: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="LL Issue Date" type="date" value={form.llIssueDate} onChange={(e) => setForm({ ...form, llIssueDate: e.target.value })} />
            <Input label="Recorded Expiry Override" type="date" value={form.llRecordedExpiryDate} onChange={(e) => setForm({ ...form, llRecordedExpiryDate: e.target.value })} />
          </div>
          <Input label="RTO Application Reference" value={form.rtoReference} onChange={(e) => setForm({ ...form, rtoReference: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
