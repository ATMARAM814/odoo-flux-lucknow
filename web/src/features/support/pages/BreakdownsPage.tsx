import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDateTime } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, Input, LoadingState, Modal, PageHeader, Select, Textarea } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface Breakdown {
  id: string;
  disruptionId: string;
  vehicleId: string;
  reportedByName: string;
  reportedAt: string;
  location: string;
  description: string;
  severity: string;
  repairStatus: string;
  disruptionSyncStatus: string;
  reassignedLessons: Array<{ lessonId: string; learnerId: string; oldVehicleId: string; newVehicleId: string }>;
  needsRebookingLessons: Array<{ lessonId: string; learnerId: string; oldVehicleId: string; reason: string }>;
  repairNotes: string | null;
}

export function BreakdownsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<Breakdown[]>([]);
  const [stats, setStats] = useState<Array<{ vehicleId: string; breakdownCount: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    vehicleId: 'V07',
    location: 'Baner Road, Pune',
    description: 'Car 7 will not start — learner waiting at gate',
    severity: 'critical',
  });

  const canRepair = user?.role === 'admin' || user?.role === 'staff' || user?.role === 'mechanic';

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [list, st] = await Promise.all([
        apiRequest<Breakdown[]>('/support/breakdowns'),
        canRepair ? apiRequest<Array<{ vehicleId: string; breakdownCount: number }>>('/support/breakdowns/stats') : Promise.resolve([]),
      ]);
      setItems(list);
      setStats(st);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load breakdowns');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const key = `DSP-${form.vehicleId.toUpperCase()}-${Date.now()}`;
      const res = await apiRequest<Breakdown>('/support/breakdowns', {
        method: 'POST',
        idempotencyKey: key,
        body: JSON.stringify({ ...form, vehicleId: form.vehicleId.toUpperCase(), disruptionId: key }),
      });
      toast.push(
        `Breakdown logged. ${res.reassignedLessons.length} reassigned, ${res.needsRebookingLessons.length} need rebooking.`,
        'success',
      );
      setOpen(false);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to report breakdown', 'error');
    }
  };

  const markRepaired = async (id: string, vehicleId: string) => {
    try {
      await apiRequest(`/support/breakdowns/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ repairStatus: 'repaired', repairNotes: 'Repaired and inspected', restoreVehicle: true }),
      });
      toast.push(`${vehicleId} restored to available`, 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to update', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Vehicle Breakdowns & Disruptions"
        subtitle="Immediate blocking, mechanic alerts, idempotent Operations disruption dispatch & reassignment tracking"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={load}><RefreshCw className="h-4 w-4" /></Button>
            <Button variant="danger" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Report Breakdown</Button>
          </div>
        }
      />

      {stats.length > 0 && (
        <Card className="p-4 mb-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Repeated Breakdown Hotspots</p>
          <div className="flex flex-wrap gap-2">
            {stats.map((s) => (
              <Badge key={s.vehicleId} tone={s.breakdownCount >= 2 ? 'rose' : 'amber'}>
                {s.vehicleId}: {s.breakdownCount} breakdown{s.breakdownCount === 1 ? '' : 's'}
              </Badge>
            ))}
          </div>
        </Card>
      )}

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-500">
          No breakdowns reported. Click &ldquo;Report Breakdown&rdquo; to simulate the Car 7 (V07) scenario.
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((b) => (
            <Card key={b.id} className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-5 w-5 text-rose-600" />
                    <h3 className="text-base font-bold text-navy-900 dark:text-white">{b.vehicleId} · {b.location}</h3>
                    <Badge tone={b.severity === 'critical' ? 'rose' : 'amber'}>{b.severity}</Badge>
                    <Badge tone={b.repairStatus === 'repaired' || b.repairStatus === 'closed' ? 'emerald' : 'amber'}>
                      {b.repairStatus.replace('_', ' ')}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{b.description}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Reported by {b.reportedByName} · {formatDateTime(b.reportedAt)} · Disruption ID: <code className="text-[11px]">{b.disruptionId}</code>
                  </p>
                </div>
                {canRepair && b.repairStatus !== 'repaired' && b.repairStatus !== 'closed' && (
                  <Button size="sm" onClick={() => markRepaired(b.id, b.vehicleId)}>
                    <CheckCircle2 className="h-4 w-4" /> Mark Repaired & Restore
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-navy-800">
                <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 p-3">
                  <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 mb-1.5">
                    Successfully Reassigned ({b.reassignedLessons.length})
                  </p>
                  {b.reassignedLessons.length === 0 ? (
                    <p className="text-xs text-slate-500">None</p>
                  ) : (
                    b.reassignedLessons.map((l) => (
                      <p key={l.lessonId} className="text-xs text-slate-700 dark:text-slate-200">
                        • Lesson <b>{l.lessonId}</b> ({l.learnerId}): {l.oldVehicleId} → <b>{l.newVehicleId}</b>
                      </p>
                    ))
                  )}
                </div>
                <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/20 p-3">
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1.5">
                    Manual Rebooking Required ({b.needsRebookingLessons.length})
                  </p>
                  {b.needsRebookingLessons.length === 0 ? (
                    <p className="text-xs text-slate-500">None</p>
                  ) : (
                    b.needsRebookingLessons.map((l) => (
                      <p key={l.lessonId} className="text-xs text-slate-700 dark:text-slate-200">
                        • Lesson <b>{l.lessonId}</b> ({l.learnerId}): {l.reason}
                      </p>
                    ))
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} title="Report Vehicle Breakdown" onClose={() => setOpen(false)}>
        <form onSubmit={handleReport} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Vehicle ID" value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })} required />
            <Select label="Severity" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </Select>
          </div>
          <Input label="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} required />
          <Textarea label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required />
          <div className="flex justify-end gap-2 pt-2" >
            <Button variant="outline" type="button" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="danger" type="submit" >Dispatch Breakdown Alert</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
