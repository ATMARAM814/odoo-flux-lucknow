import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardCheck, Plus, XCircle } from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDate, formatPaise } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, Input, LoadingState, Modal, PageHeader } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface RtoAttempt {
  id: string;
  learnerId: string;
  attemptNo: number;
  testDate: string;
  testTime: string | null;
  rtoReference: string | null;
  practisedVehicleId: string | null;
  reservedVehicleId: string | null;
  vehicleReservationStatus: string;
  result: string;
  recommendedExtraLessons: number;
  recommendedNextCourse: string | null;
  examinerNotes: string | null;
  pendingBalancePaise: number;
}

export function RtoTestsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [attempts, setAttempts] = useState<RtoAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [conflictInfo, setConflictInfo] = useState<{ message: string; alternatives: Array<{ vehicleId: string; start: string; label: string }> } | null>(null);
  const [form, setForm] = useState({
    learnerId: 'L01',
    testDate: new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10),
    testTime: '10:00',
    vehicleId: '',
    rtoReference: 'RTO-PN-2026-881',
  });

  const canManage = user?.role === 'admin' || user?.role === 'staff';

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setAttempts(await apiRequest<RtoAttempt[]>('/support/rto-tests'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load RTO tests');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSchedule = async (e: React.FormEvent, overrideVehicle?: string, overrideTime?: string) => {
    e.preventDefault();
    setConflictInfo(null);
    try {
      const res = await apiRequest<{
        confirmed: boolean;
        conflict: boolean;
        message?: string;
        alternatives?: Array<{ vehicleId: string; start: string; label: string }>;
      }>('/support/rto-tests/schedule', {
        method: 'POST',
        body: JSON.stringify({
          learnerId: form.learnerId.toUpperCase(),
          testDate: form.testDate,
          testTime: overrideTime || form.testTime,
          vehicleId: overrideVehicle || form.vehicleId || null,
          rtoReference: form.rtoReference || null,
        }),
      });
      if (res.conflict) {
        setConflictInfo({ message: res.message || 'Conflict detected', alternatives: res.alternatives || [] });
        return;
      }
      toast.push('RTO driving test scheduled & vehicle reserved', 'success');
      setOpen(false);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to schedule test', 'error');
    }
  };

  const recordResult = async (id: string, result: 'passed' | 'failed') => {
    try {
      await apiRequest(`/support/rto-tests/${id}/result`, {
        method: 'PATCH',
        body: JSON.stringify({
          result,
          examinerNotes: result === 'passed' ? 'Clean test run.' : 'Needs extra reverse parking & hill start practice.',
          recommendedExtraLessons: result === 'failed' ? 3 : 0,
        }),
      });
      toast.push(`Result recorded: ${result}`, 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to record result', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="RTO Driving Test Management"
        subtitle="Validates 30-day waiting period & 6-month expiry · Reserves practised car through Operations API"
        actions={canManage && <Button onClick={() => { setConflictInfo(null); setOpen(true); }}><Plus className="h-4 w-4" /> Schedule RTO Test</Button>}
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading ? (
        <LoadingState />
      ) : attempts.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-500">
          No RTO driving tests scheduled yet.
        </Card>
      ) : (
        <div className="space-y-3">
          {attempts.map((a) => (
            <Card key={a.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ClipboardCheck className="h-4 w-4 text-teal-600" />
                    <span className="font-bold text-navy-900 dark:text-white">{a.learnerId} · Attempt #{a.attemptNo}</span>
                    <Badge tone={a.result === 'passed' ? 'emerald' : a.result === 'failed' ? 'rose' : 'sky'}>{a.result}</Badge>
                    <Badge tone={a.vehicleReservationStatus === 'confirmed' ? 'emerald' : 'amber'}>
                      Car: {a.reservedVehicleId || a.practisedVehicleId || 'TBD'} ({a.vehicleReservationStatus})
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Date: <b>{formatDate(a.testDate)}</b> {a.testTime || ''} · RTO Ref: <b>{a.rtoReference || 'Pending'}</b>
                  </p>
                  {a.pendingBalancePaise > 0 && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                      <AlertCircle className="h-3.5 w-3.5" /> Pending fees: {formatPaise(a.pendingBalancePaise)}
                    </p>
                  )}
                  {a.result === 'failed' && a.recommendedExtraLessons > 0 && (
                    <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">
                      Follow-up: Recommend {a.recommendedExtraLessons} extra practical lessons before retest.
                    </p>
                  )}
                  {a.result === 'passed' && (
                    <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
                      Passed! Review requested · Suggested next course: {a.recommendedNextCourse || 'REFRESH'}.
                    </p>
                  )}
                </div>
                {canManage && a.result === 'scheduled' && (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => recordResult(a.id, 'passed')}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Pass
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => recordResult(a.id, 'failed')}>
                      <XCircle className="h-3.5 w-3.5" /> Fail
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} title="Schedule RTO Driving Test" onClose={() => setOpen(false)}>
        <form onSubmit={(e) => handleSchedule(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Learner ID" value={form.learnerId} onChange={(e) => setForm({ ...form, learnerId: e.target.value })} required />
            <Input label="RTO Reference (manual)" value={form.rtoReference} onChange={(e) => setForm({ ...form, rtoReference: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Test Date"
              type="date"
              min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)}
              value={form.testDate}
              onChange={(e) => setForm({ ...form, testDate: e.target.value })}
              required
            />
            <Input label="Test Time" type="time" value={form.testTime} onChange={(e) => setForm({ ...form, testTime: e.target.value })} required />
          </div>
          <Input label="Override Vehicle ID (leave blank for practised car)" placeholder="e.g. V02" value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })} />

          {conflictInfo && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2 text-xs">
              <p className="font-semibold text-amber-900 dark:text-amber-200">{conflictInfo.message}</p>
              <div className="flex flex-wrap gap-2">
                {conflictInfo.alternatives.map((alt, i) => (
                  <Button
                    key={i}
                    size="sm"
                    variant="outline"
                    type="button"
                    onClick={(e) => handleSchedule(e, alt.vehicleId, alt.start.slice(11, 16))}
                  >
                    {alt.label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Reserve Vehicle & Schedule</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
