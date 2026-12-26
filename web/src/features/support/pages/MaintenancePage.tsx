import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Wrench } from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { formatDate, formatPaise } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, Input, LoadingState, Modal, PageHeader, Select, Textarea } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface MaintenanceRec {
  id: string;
  vehicleId: string;
  maintenanceType: string;
  title: string;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  scheduledDate: string;
  nextServiceDate: string | null;
  costPaise: number;
  downtimeHours: number;
  technicianName: string | null;
  notes: string | null;
}

export function MaintenancePage() {
  const toast = useToast();
  const [items, setItems] = useState<MaintenanceRec[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    vehicleId: 'V03',
    maintenanceType: 'scheduled_service',
    title: '',
    status: 'in_progress',
    scheduledDate: new Date().toISOString().slice(0, 10),
    nextServiceDate: '',
    costRupees: '0',
    downtimeHours: '0',
    technicianName: 'Manoj Patil',
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setItems(await apiRequest<MaintenanceRec[]>('/support/maintenance'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load maintenance records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/support/maintenance', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: form.vehicleId.toUpperCase(),
          maintenanceType: form.maintenanceType,
          title: form.title,
          status: form.status,
          scheduledDate: form.scheduledDate,
          nextServiceDate: form.nextServiceDate || null,
          costPaise: Math.round((Number(form.costRupees) || 0) * 100),
          downtimeHours: Number(form.downtimeHours) || 0,
          technicianName: form.technicianName || null,
          notes: form.notes || null,
        }),
      });
      toast.push('Maintenance record saved', 'success');
      setOpen(false);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to save', 'error');
    }
  };

  const completeRecord = async (rec: MaintenanceRec) => {
    try {
      await apiRequest(`/support/maintenance/${rec.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'completed', restoreVehicle: true }),
      });
      toast.push(`${rec.vehicleId} repaired & returned to available`, 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to complete', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Maintenance & Servicing"
        subtitle="Schedule services, block vehicles during repair, track costs & downtime"
        actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Log Maintenance</Button>}
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading ? (
        <LoadingState />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Vehicle</th>
                  <th className="px-4 py-3 text-left">Service</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Tech</th>
                  <th className="px-4 py-3 text-right">Cost</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                {items.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-semibold">{m.vehicleId}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium flex items-center gap-1.5"><Wrench className="h-3.5 w-3.5 text-amber-600" /> {m.title}</p>
                      <p className="text-xs text-slate-500 capitalize">{m.maintenanceType.replace('_', ' ')} · {m.downtimeHours}h downtime</p>
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums">{formatDate(m.scheduledDate)}</td>
                    <td className="px-4 py-3 text-xs">{m.technicianName || '—'}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{formatPaise(m.costPaise)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={m.status === 'completed' ? 'emerald' : m.status === 'in_progress' ? 'amber' : 'sky'}>
                        {m.status.replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {m.status !== 'completed' && m.status !== 'cancelled' && (
                        <Button size="sm" variant="outline" onClick={() => completeRecord(m)}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Complete & Restore
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={open} title="Log Maintenance / Service" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Vehicle ID" value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })} required />
            <Select label="Type" value={form.maintenanceType} onChange={(e) => setForm({ ...form, maintenanceType: e.target.value })}>
              <option value="scheduled_service">Scheduled Service</option>
              <option value="repair">Repair</option>
              <option value="inspection">Inspection</option>
              <option value="tyre">Tyre</option>
              <option value="battery">Battery</option>
            </Select>
          </div>
          <Input label="Title" placeholder="10,000 km brake check" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="scheduled">Scheduled</option>
              <option value="in_progress">In Progress (Blocks Vehicle)</option>
              <option value="completed">Completed</option>
            </Select>
            <Input label="Technician" value={form.technicianName} onChange={(e) => setForm({ ...form, technicianName: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Scheduled Date" type="date" value={form.scheduledDate} onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })} required />
            <Input label="Next Service Date" type="date" value={form.nextServiceDate} onChange={(e) => setForm({ ...form, nextServiceDate: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Cost (₹)" type="number" min="0" value={form.costRupees} onChange={(e) => setForm({ ...form, costRupees: e.target.value })} />
            <Input label="Downtime (hrs)" type="number" step="0.5" min="0" value={form.downtimeHours} onChange={(e) => setForm({ ...form, downtimeHours: e.target.value })} />
          </div>
          <Textarea label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save Record</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
