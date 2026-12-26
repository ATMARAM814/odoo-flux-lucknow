import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDateTime } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, Input, LoadingState, Modal, PageHeader, Select, Textarea } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';
import { Vehicle } from '../types';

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
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [stats, setStats] = useState<Array<{ vehicleId: string; breakdownCount: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    vehicleId: '',
    location: '',
    description: '',
    severity: 'high',
  });

  // Only instructors report breakdowns; Admin/Staff/Mechanic monitor & handle repairs
  const canReport = user?.role === 'instructor';
  const canRepair = user?.role === 'admin' || user?.role === 'staff';
  const activeBreakdownVehicleIds = new Set(
    items
      .filter((b) => b.repairStatus !== 'repaired' && b.repairStatus !== 'closed')
      .map((b) => b.vehicleId.toUpperCase()),
  );
  const reportableVehicles = vehicles.filter(
    (v) =>
      v.status !== 'breakdown' &&
      v.status !== 'under_maintenance' &&
      v.status !== 'inactive' &&
      !activeBreakdownVehicleIds.has(v.id.toUpperCase()),
  );
  const selectedVehicleId = form.vehicleId.trim().toUpperCase();
  const isBlockedForInstructor = user?.role === 'instructor' && activeBreakdownVehicleIds.has(selectedVehicleId);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [list, st, vList] = await Promise.all([
        apiRequest<Breakdown[]>('/support/breakdowns'),
        canRepair
          ? apiRequest<Array<{ vehicleId: string; breakdownCount: number }>>('/support/breakdowns/stats')
          : Promise.resolve([]),
        apiRequest<Vehicle[]>('/support/vehicles'),
      ]);
      setItems(list);
      setStats(st);
      setVehicles(vList);
    } catch (e) {
      if (!silent) setError(e instanceof Error ? e.message : 'Failed to load breakdowns');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Initial load + automatic 15-second real-time refresh from Supabase
  useEffect(() => {
    load();
    const timer = setInterval(() => load(true), 15000);
    return () => clearInterval(timer);
  }, []);

  const openReportModal = () => {
    const firstVeh = reportableVehicles[0]?.id || '';
    setForm({ vehicleId: firstVeh, location: '', description: '', severity: 'high' });
    setOpen(true);
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.vehicleId) {
      toast.push('Please select a vehicle', 'error');
      return;
    }
    if (isBlockedForInstructor) {
      toast.push(`${selectedVehicleId} already has an active breakdown. Wait until admin marks it repaired & restored.`, 'error');
      return;
    }
    setSubmitting(true);
    try {
      const key = `DSP-${form.vehicleId.toUpperCase()}-${Date.now()}`;
      const res = await apiRequest<Breakdown>('/support/breakdowns', {
        method: 'POST',
        idempotencyKey: key,
        body: JSON.stringify({
          vehicleId: form.vehicleId,
          location: form.location.trim(),
          description: form.description.trim(),
          severity: form.severity,
          disruptionId: key,
        }),
      });
      toast.push(
        `Breakdown reported for ${res.vehicleId}. ${res.reassignedLessons.length} reassigned, ${res.needsRebookingLessons.length} need rebooking.`,
        'success',
      );
      setOpen(false);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to report breakdown', 'error');
    } finally {
      setSubmitting(false);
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
        subtitle={
          canReport
            ? 'Report an on-road vehicle breakdown immediately to alert maintenance and reassign upcoming lessons'
            : 'Real-time feed of vehicle breakdowns reported by instructors'
        }
        actions={
          <div className="flex items-center gap-2">
            {canReport && (
              <Button variant="danger" onClick={openReportModal}>
                <Plus className="h-4 w-4" /> Report Breakdown
              </Button>
            )}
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

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={() => load()} /></div>}
      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <Card className="p-10 text-center text-sm text-slate-500">
          {canReport
            ? 'No breakdowns reported yet. Click "Report Breakdown" if your assigned vehicle has an issue.'
            : 'No breakdowns reported by instructors yet.'}
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((b) => (
            <Card key={b.id} className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <AlertTriangle className="h-5 w-5 text-rose-600" />
                    <h3 className="text-base font-bold text-navy-900 dark:text-white">{b.vehicleId} · {b.location}</h3>
                    <Badge tone={b.severity === 'critical' ? 'rose' : 'amber'}>{b.severity}</Badge>
                    <Badge tone={b.repairStatus === 'repaired' || b.repairStatus === 'closed' ? 'emerald' : 'amber'}>
                      {b.repairStatus.replace('_', ' ')}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{b.description}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Reported by <b>{b.reportedByName}</b> · {formatDateTime(b.reportedAt)} · Disruption ID: <code className="text-[11px]">{b.disruptionId}</code>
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

      {canReport && (
        <Modal open={open} title="Report Vehicle Breakdown" onClose={() => setOpen(false)}>
          <form onSubmit={handleReport} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Vehicle"
                value={form.vehicleId}
                onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}
                required
              >
                <option value="">
                  {reportableVehicles.length === 0 ? 'No active vehicles available' : 'Select vehicle...'}
                </option>
                {reportableVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id} · {v.manufacturer} {v.model} ({v.registrationNumber})
                  </option>
                ))}
              </Select>
              <Select
                label="Severity"
                value={form.severity}
                onChange={(e) => setForm({ ...form, severity: e.target.value })}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </Select>
            </div>
            <Input
              label="Current Location"
              placeholder="e.g. Baner Road, near Balewadi High Street"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              required
            />
            <Textarea
              label="Issue Description"
              placeholder="Describe what happened (e.g. engine won't start, flat tyre, brake issue)..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              required
            />
            {isBlockedForInstructor && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200">
                Breakdown already reported for <b>{selectedVehicleId}</b>. You cannot report another breakdown until an admin marks it repaired &amp; restored.
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" type="button" onClick={() => setOpen(false)}>Cancel</Button>
              <Button variant="danger" type="submit" loading={submitting} disabled={isBlockedForInstructor}>Submit Breakdown Report</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
