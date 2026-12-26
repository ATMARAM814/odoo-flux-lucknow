import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Plus, Wrench } from 'lucide-react';
import { addDaysIst, getTodayIst } from '../../../shared/dateUtils';
import { apiRequest } from '../../../shared/api';
import { formatDate, formatPaise } from '../../../shared/types';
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
  Textarea,
} from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';
import { Vehicle } from '../types';

interface MaintenanceRec {
  id: string;
  vehicleId: string;
  maintenanceType: string;
  title: string;
  description: string | null;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  scheduledDate: string;
  startedAt: string | null;
  completedAt: string | null;
  nextServiceDate: string | null;
  costPaise: number;
  downtimeHours: number;
  technicianName: string | null;
  notes: string | null;
}

const REASON_OPTIONS = [
  { value: 'scheduled_service', label: 'Routine Servicing' },
  { value: 'repair', label: 'Engine / Mechanical Repair' },
  { value: 'tyre', label: 'Tyre Replacement' },
  { value: 'battery', label: 'Battery Replacement' },
  { value: 'inspection', label: 'Safety Inspection' },
];

const REASON_LABELS: Record<string, string> = Object.fromEntries(
  REASON_OPTIONS.map((o) => [o.value, o.label]),
);

const todayStr = () => getTodayIst();

export function MaintenancePage() {
  const toast = useToast();
  const [items, setItems] = useState<MaintenanceRec[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Step 1-3: Send Vehicle for Maintenance modal
  const [sendOpen, setSendOpen] = useState(false);
  const [submittingSend, setSubmittingSend] = useState(false);
  const [sendForm, setSendForm] = useState({
    vehicleId: '',
    maintenanceType: 'scheduled_service',
    title: '',
    description: '',
    scheduledDate: todayStr(),
    technicianName: '',
    blockVehicleNow: true,
  });

  // Step 4-6: Complete Maintenance & Return modal
  const [completing, setCompleting] = useState<MaintenanceRec | null>(null);
  const [submittingComplete, setSubmittingComplete] = useState(false);
  const [completeForm, setCompleteForm] = useState({
    workPerformed: '',
    costRupees: '',
    completionDate: todayStr(),
    downtimeHours: '',
    nextServiceDate: '',
    restoreVehicle: true,
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [mList, vList] = await Promise.all([
        apiRequest<MaintenanceRec[]>('/support/maintenance'),
        apiRequest<Vehicle[]>('/support/vehicles'),
      ]);
      setItems(mList);
      setVehicles(vList);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load maintenance records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const vehicleMap = useMemo(() => {
    const m: Record<string, Vehicle> = {};
    for (const v of vehicles) m[v.id] = v;
    return m;
  }, [vehicles]);

  const filtered = useMemo(
    () => (statusFilter ? items.filter((i) => i.status === statusFilter) : items),
    [items, statusFilter],
  );

  const stats = useMemo(
    () => ({
      active: items.filter((i) => i.status === 'in_progress').length,
      scheduled: items.filter((i) => i.status === 'scheduled').length,
      completed: items.filter((i) => i.status === 'completed').length,
      totalCostPaise: items.reduce((s, i) => s + (i.costPaise || 0), 0),
    }),
    [items],
  );

  const sendableVehicles = useMemo(
    () => vehicles.filter((v) => v.status === 'available' || v.status === 'breakdown'),
    [vehicles],
  );

  const openSendModal = () => {
    const firstAvailable = sendableVehicles.find((v) => v.status === 'available')?.id || sendableVehicles[0]?.id || '';
    setSendForm({
      vehicleId: firstAvailable,
      maintenanceType: 'scheduled_service',
      title: '',
      description: '',
      scheduledDate: todayStr(),
      technicianName: '',
      blockVehicleNow: true,
    });
    setSendOpen(true);
  };

  const handleSendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendForm.vehicleId) {
      toast.push('Please select a vehicle', 'error');
      return;
    }
    setSubmittingSend(true);
    try {
      const reasonLabel = REASON_LABELS[sendForm.maintenanceType] || 'Maintenance';
      await apiRequest('/support/maintenance', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: sendForm.vehicleId,
          maintenanceType: sendForm.maintenanceType,
          title: sendForm.title.trim() || reasonLabel,
          description: sendForm.description.trim() || null,
          status: sendForm.blockVehicleNow ? 'in_progress' : 'scheduled',
          scheduledDate: sendForm.scheduledDate,
          technicianName: sendForm.technicianName.trim() || null,
          costPaise: 0,
          downtimeHours: 0,
        }),
      });
      toast.push(
        sendForm.blockVehicleNow
          ? `${sendForm.vehicleId} marked unavailable and sent for maintenance`
          : `Maintenance scheduled for ${sendForm.vehicleId}`,
        'success',
      );
      setSendOpen(false);
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to save maintenance request', 'error');
    } finally {
      setSubmittingSend(false);
    }
  };

  const openCompleteModal = (rec: MaintenanceRec) => {
    const suggestedNext = new Date();
    suggestedNext.setMonth(suggestedNext.getMonth() + 3);
    setCompleteForm({
      workPerformed: rec.notes || '',
      costRupees: rec.costPaise ? String(rec.costPaise / 100) : '',
      completionDate: todayStr(),
      downtimeHours: rec.downtimeHours ? String(rec.downtimeHours) : '',
      nextServiceDate: rec.nextServiceDate || suggestedNext.toISOString().slice(0, 10),
      restoreVehicle: true,
    });
    setCompleting(rec);
  };

  const handleCompleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completing) return;
    setSubmittingComplete(true);
    try {
      await apiRequest(`/support/maintenance/${completing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'completed',
          notes: completeForm.workPerformed.trim() || null,
          costPaise: Math.round((Number(completeForm.costRupees) || 0) * 100),
          downtimeHours: Number(completeForm.downtimeHours) || 0,
          completedAt: `${completeForm.completionDate}T12:00:00+05:30`,
          nextServiceDate: completeForm.nextServiceDate || null,
          restoreVehicle: completeForm.restoreVehicle,
        }),
      });
      toast.push(
        completeForm.restoreVehicle
          ? `${completing.vehicleId} returned and restored to Available`
          : `${completing.vehicleId} maintenance marked completed`,
        'success',
      );
      setCompleting(null);
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to complete maintenance', 'error');
    } finally {
      setSubmittingComplete(false);
    }
  };

  const startScheduled = async (rec: MaintenanceRec) => {
    try {
      await apiRequest(`/support/maintenance/${rec.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'in_progress' }),
      });
      toast.push(`${rec.vehicleId} is now unavailable (under maintenance)`, 'success');
      load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to start maintenance', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Vehicle Maintenance"
        subtitle="Send vehicles for service, block availability during repair, record completion expenses & schedule next service reminders"
        actions={
          <Button onClick={openSendModal}>
            <Plus className="h-4 w-4" /> Send Vehicle for Maintenance
          </Button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <StatCard label="In Maintenance" value={stats.active} icon={<Wrench className="h-5 w-5" />} tone="amber" />
        <StatCard label="Scheduled" value={stats.scheduled} icon={<CalendarClock className="h-5 w-5" />} tone="teal" />
        <StatCard label="Completed" value={stats.completed} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
        <StatCard label="Total Expense" value={formatPaise(stats.totalCostPaise)} tone="navy" />
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { k: '', l: 'All' },
          { k: 'in_progress', l: 'In Maintenance' },
          { k: 'scheduled', l: 'Scheduled' },
          { k: 'completed', l: 'Completed' },
        ].map((t) => (
          <Button
            key={t.k}
            size="sm"
            variant={statusFilter === t.k ? 'primary' : 'outline'}
            onClick={() => setStatusFilter(t.k)}
          >
            {t.l}
          </Button>
        ))}
      </div>

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading ? (
        <LoadingState />
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center text-sm text-slate-500">
          No maintenance records found. Click <b>Send Vehicle for Maintenance</b> to start.
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-fixed">
              <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="w-[18%] px-4 py-3 text-left">Vehicle</th>
                  <th className="w-[30%] px-4 py-3 text-left">Reason &amp; Work</th>
                  <th className="w-[22%] px-4 py-3 text-left">Dates</th>
                  <th className="w-[15%] px-4 py-3 text-right">Expense</th>
                  <th className="w-[15%] px-4 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                {filtered.map((m) => {
                  const veh = vehicleMap[m.vehicleId];
                  const hasAction = m.status !== 'completed' && m.status !== 'cancelled';
                  return (
                    <tr key={m.id} className="align-middle">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy-900 dark:text-white">{m.vehicleId}</p>
                        {veh && <p className="text-xs text-slate-500">{veh.manufacturer} {veh.model}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium flex items-center gap-1.5">
                          <Wrench className="h-3.5 w-3.5 shrink-0 text-amber-600" /> {m.title}
                        </p>
                        <p className="text-xs text-slate-500">
                          {REASON_LABELS[m.maintenanceType] || m.maintenanceType}
                        </p>
                        {m.notes && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Work: {m.notes}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums space-y-0.5">
                        <p>Start: {formatDate(m.scheduledDate)}</p>
                        {m.completedAt && <p className="text-emerald-700 dark:text-emerald-400">Done: {formatDate(m.completedAt)}</p>}
                        {m.nextServiceDate && <p className="text-teal-700 dark:text-teal-400">Next Due: {formatDate(m.nextServiceDate)}</p>}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {m.costPaise > 0 ? formatPaise(m.costPaise) : '—'}
                        {m.downtimeHours > 0 && <p className="text-[11px] font-normal text-slate-500">{m.downtimeHours}h downtime</p>}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex flex-col items-center gap-1.5">
                          <Badge tone={m.status === 'completed' ? 'emerald' : m.status === 'in_progress' ? 'amber' : 'sky'}>
                            {m.status === 'in_progress' ? 'In Maintenance' : m.status}
                          </Badge>
                          {hasAction && (
                            <div className="flex flex-wrap justify-center gap-1">
                              {m.status === 'scheduled' && (
                                <Button size="sm" variant="outline" onClick={() => startScheduled(m)}>
                                  Mark Unavailable
                                </Button>
                              )}
                              <Button size="sm" onClick={() => openCompleteModal(m)}>
                                <CheckCircle2 className="h-3.5 w-3.5" /> Complete
                              </Button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Modal 1: Send Vehicle for Maintenance (Steps 1-3) */}
      <Modal open={sendOpen} title="Send Vehicle for Maintenance" onClose={() => setSendOpen(false)}>
        <form onSubmit={handleSendSubmit} className="space-y-3.5">
          <Select
            label="1. Select Vehicle"
            value={sendForm.vehicleId}
            onChange={(e) => setSendForm({ ...sendForm, vehicleId: e.target.value })}
            required
          >
            <option value="">
              {sendableVehicles.length === 0 ? 'No vehicles eligible for maintenance' : 'Choose a vehicle...'}
            </option>
            {sendableVehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.id} · {v.manufacturer} {v.model} ({v.registrationNumber}) — {v.status.replace('_', ' ')}
              </option>
            ))}
          </Select>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="2. Maintenance Reason"
              value={sendForm.maintenanceType}
              onChange={(e) => setSendForm({ ...sendForm, maintenanceType: e.target.value })}
            >
              {REASON_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
            <Input
              label="Service Date"
              type="date"
              value={sendForm.scheduledDate}
              onChange={(e) => setSendForm({ ...sendForm, scheduledDate: e.target.value })}
              required
            />
          </div>

          <Input
            label="Issue Summary"
            placeholder="e.g. Rear brake pad noise, tyre wear, 10,000 km service"
            value={sendForm.title}
            onChange={(e) => setSendForm({ ...sendForm, title: e.target.value })}
            required
          />

          <Textarea
            label="Additional Details (optional)"
            placeholder="Describe symptoms or specific requests..."
            value={sendForm.description}
            onChange={(e) => setSendForm({ ...sendForm, description: e.target.value })}
          />

          <label className="flex items-center gap-2.5 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
            <input
              type="checkbox"
              checked={sendForm.blockVehicleNow}
              onChange={(e) => setSendForm({ ...sendForm, blockVehicleNow: e.target.checked })}
              className="h-4 w-4 accent-teal-600"
            />
            <span>
              <b>3. Mark vehicle unavailable immediately</b> (blocks lesson bookings until maintenance is completed)
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setSendOpen(false)}>Cancel</Button>
            <Button type="submit" loading={submittingSend}>
              {sendForm.blockVehicleNow ? 'Mark for Maintenance' : 'Schedule Maintenance'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal 2: Complete Maintenance & Return Vehicle (Steps 4-6) */}
      <Modal
        open={Boolean(completing)}
        title={completing ? `Complete Maintenance · ${completing.vehicleId}` : 'Complete Maintenance'}
        onClose={() => setCompleting(null)}
      >
        {completing && (
          <form onSubmit={handleCompleteSubmit} className="space-y-3.5">
            <div className="rounded-lg bg-slate-50 dark:bg-navy-800/60 p-3 text-xs text-slate-600 dark:text-slate-300">
              <b>{completing.title}</b> ({REASON_LABELS[completing.maintenanceType] || completing.maintenanceType})
              <p className="mt-0.5">Started: {formatDate(completing.scheduledDate)}</p>
            </div>

            <Textarea
              label="4. Work Performed"
              placeholder="Describe repairs, parts replaced, or servicing completed..."
              value={completeForm.workPerformed}
              onChange={(e) => setCompleteForm({ ...completeForm, workPerformed: e.target.value })}
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Total Expense (₹)"
                type="number"
                min="0"
                placeholder="e.g. 3500"
                value={completeForm.costRupees}
                onChange={(e) => setCompleteForm({ ...completeForm, costRupees: e.target.value })}
                required
              />
              <Input
                label="Completion Date"
                type="date"
                value={completeForm.completionDate}
                onChange={(e) => setCompleteForm({ ...completeForm, completionDate: e.target.value })}
                required
              />
              <Input
                label="Downtime (hrs)"
                type="number"
                step="0.5"
                min="0"
                placeholder="e.g. 6"
                value={completeForm.downtimeHours}
                onChange={(e) => setCompleteForm({ ...completeForm, downtimeHours: e.target.value })}
              />
            </div>

            <Input
              label="6. Next Service Due Date (creates automatic reminder 7 days prior)"
              type="date"
              min={addDaysIst(1)}
              value={completeForm.nextServiceDate}
              onChange={(e) => setCompleteForm({ ...completeForm, nextServiceDate: e.target.value })}
            />

            <label className="flex items-center gap-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-900 dark:text-emerald-200 cursor-pointer">
              <input
                type="checkbox"
                checked={completeForm.restoreVehicle}
                onChange={(e) => setCompleteForm({ ...completeForm, restoreVehicle: e.target.checked })}
                className="h-4 w-4 accent-teal-600"
              />
              <span>
                <b>5. Restore vehicle to Available</b> so it can be booked for lessons again
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" type="button" onClick={() => setCompleting(null)}>Cancel</Button>
              <Button type="submit" loading={submittingComplete}>
                Save Completion & Return Vehicle
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
