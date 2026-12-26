import React, { useEffect, useState } from 'react';
import { Car, Bike, Plus, Search, Wrench, CheckCircle2, AlertTriangle } from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDate, formatDateTime, formatPaise } from '../../../shared/types';
import {
  Badge,
  BadgeTone,
  Button,
  Card,
  ErrorBanner,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Select,
  StatCard,
} from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';
import { FleetStats, Vehicle, VehicleDetail } from '../types';

const STATUS_TONE: Record<Vehicle['status'], BadgeTone> = {
  available: 'emerald',
  in_use: 'sky',
  under_maintenance: 'amber',
  breakdown: 'rose',
  inactive: 'slate',
};

export function FleetPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [stats, setStats] = useState<FleetStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<VehicleDetail | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    id: '',
    registrationNumber: '',
    vehicleType: 'car',
    manufacturer: '',
    model: '',
    dualControl: true,
    condition: 'good',
    odometerKm: '0',
    insuranceProvider: 'New India Assurance',
    insuranceExpiry: '',
    nextServiceDate: '',
  });

  const canManage = user?.role === 'admin' || user?.role === 'staff';
  const canUpdateStatus = canManage || user?.role === 'mechanic';

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (typeFilter) qs.set('vehicleType', typeFilter);
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const [list, st] = await Promise.all([
        apiRequest<Vehicle[]>(`/support/vehicles?${qs.toString()}`),
        apiRequest<FleetStats>('/support/vehicles/stats'),
      ]);
      setVehicles(list);
      setStats(st);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load fleet');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [typeFilter, statusFilter]);

  const openDetail = async (id: string) => {
    try {
      const d = await apiRequest<VehicleDetail>(`/support/vehicles/${id}`);
      setSelected(d);
      setDetailOpen(true);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to load vehicle', 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/support/vehicles', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          odometerKm: Number(form.odometerKm) || 0,
          insuranceExpiry: form.insuranceExpiry || null,
          nextServiceDate: form.nextServiceDate || null,
        }),
      });
      toast.push('Vehicle added to fleet', 'success');
      setCreateOpen(false);
      setForm({
        id: '',
        registrationNumber: '',
        vehicleType: 'car',
        manufacturer: '',
        model: '',
        dualControl: true,
        condition: 'good',
        odometerKm: '0',
        insuranceProvider: 'New India Assurance',
        insuranceExpiry: '',
        nextServiceDate: '',
      });
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to add vehicle', 'error');
    }
  };

  const handleStatusChange = async (id: string, status: Vehicle['status']) => {
    try {
      await apiRequest(`/support/vehicles/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.push(`${id} marked ${status.replace('_', ' ')}`, 'success');
      load();
      if (selected?.id === id) openDetail(id);
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to update status', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Vehicle & Fleet Management"
        subtitle="12 dual-control training cars & 6 gearless scooters · Live bookings synced from Operations"
        actions={
          canManage && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Add Vehicle
            </Button>
          )
        }
      />

      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
          <StatCard label="Total Fleet" value={stats.total} sub={`${stats.cars} cars · ${stats.scooters} scooters`} icon={<Car className="h-5 w-5" />} tone="navy" />
          <StatCard label="Available" value={stats.available} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
          <StatCard label="In Use" value={stats.inUse} icon={<Bike className="h-5 w-5" />} tone="teal" />
          <StatCard label="Maintenance" value={stats.underMaintenance} icon={<Wrench className="h-5 w-5" />} tone="amber" />
          <StatCard label="Breakdown" value={stats.breakdown} icon={<AlertTriangle className="h-5 w-5" />} tone="rose" />
        </div>
      )}

      <Card className="p-4 mb-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              placeholder="Search ID, registration, make or model..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load()}
              className="w-full rounded-lg border border-slate-300 dark:border-navy-700 bg-white dark:bg-navy-950 pl-9 pr-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="sm:w-40">
            <option value="">All types</option>
            <option value="car">Cars</option>
            <option value="scooter">Scooters</option>
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="sm:w-48">
            <option value="">All statuses</option>
            <option value="available">Available</option>
            <option value="in_use">In Use</option>
            <option value="under_maintenance">Under Maintenance</option>
            <option value="breakdown">Breakdown</option>
            <option value="inactive">Inactive</option>
          </Select>
          <Button variant="outline" onClick={load}>Filter</Button>
        </div>
      </Card>

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}

      {loading ? (
        <LoadingState label="Loading fleet..." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-left">ID</th>
                  <th className="px-4 py-3 text-left">Registration</th>
                  <th className="px-4 py-3 text-left">Vehicle</th>
                  <th className="px-4 py-3 text-left">Type</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-left">Insurance Exp.</th>
                  <th className="px-4 py-3 text-left">Next Service</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                {vehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-navy-800/30">
                    <td className="px-4 py-3 font-semibold text-navy-900 dark:text-white">{v.id}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-700 dark:text-slate-300">{v.registrationNumber}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-navy-900 dark:text-white">{v.manufacturer} {v.model}</p>
                      <p className="text-xs text-slate-500">{v.dualControl ? 'Dual-control' : 'Standard'} · {v.odometerKm.toLocaleString('en-IN')} km</p>
                    </td>
                    <td className="px-4 py-3 capitalize">{v.vehicleType}</td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONE[v.status]}>{v.status.replace('_', ' ')}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums">{formatDate(v.insuranceExpiry)}</td>
                    <td className="px-4 py-3 text-xs tabular-nums">{formatDate(v.nextServiceDate)}</td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => openDetail(v.id)}>View</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Vehicle Detail Modal */}
      <Modal open={detailOpen} title={selected ? `${selected.id} · ${selected.manufacturer} ${selected.model}` : 'Vehicle'} onClose={() => setDetailOpen(false)} wide>
        {selected && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div className="rounded-lg bg-slate-50 dark:bg-navy-800/60 p-3">
                <p className="text-xs text-slate-500">Registration</p>
                <p className="font-semibold tabular-nums">{selected.registrationNumber}</p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-navy-800/60 p-3">
                <p className="text-xs text-slate-500">Status</p>
                <Badge tone={STATUS_TONE[selected.status]}>{selected.status.replace('_', ' ')}</Badge>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-navy-800/60 p-3">
                <p className="text-xs text-slate-500">Fuel & Expenses</p>
                <p className="font-semibold tabular-nums">{formatPaise(selected.counts.fuelTotalPaise)}</p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-navy-800/60 p-3">
                <p className="text-xs text-slate-500">Breakdowns / Fines</p>
                <p className="font-semibold tabular-nums">{selected.counts.breakdowns} / {selected.counts.fines}</p>
              </div>
            </div>

            {canUpdateStatus && (
              <div className="flex flex-wrap items-center gap-2 border-y border-slate-200 dark:border-navy-800 py-3">
                <span className="text-xs font-medium text-slate-500 mr-2">Change status:</span>
                {(['available', 'in_use', 'under_maintenance', 'breakdown', 'inactive'] as Vehicle['status'][]).map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={selected.status === st ? 'primary' : 'outline'}
                    onClick={() => handleStatusChange(selected.id, st)}
                  >
                    {st.replace('_', ' ')}
                  </Button>
                ))}
              </div>
            )}

            <div>
              <h4 className="text-sm font-semibold text-navy-900 dark:text-white mb-2">
                Bookings from Operations ({selected.bookings.length})
              </h4>
              {selected.bookings.length === 0 ? (
                <p className="text-xs text-slate-500">No active or recent lessons recorded for this vehicle.</p>
              ) : (
                <div className="space-y-2">
                  {selected.bookings.map((b) => (
                    <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-navy-800 p-3 text-xs">
                      <div>
                        <span className="font-semibold">{b.id}</span> · Learner {b.learnerId} · Instructor {b.instructorId}
                        <p className="text-slate-500">{formatDateTime(b.start)} — {formatDateTime(b.end)}</p>
                      </div>
                      <Badge tone={b.status === 'booked' ? 'sky' : b.status === 'completed' ? 'emerald' : 'amber'}>
                        {b.status.replace('_', ' ')}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Add Vehicle Modal */}
      <Modal open={createOpen} title="Add Vehicle to Fleet" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Vehicle ID" placeholder="V13" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} required />
            <Input label="Registration No." placeholder="MH-12-FG-1013" value={form.registrationNumber} onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Type" value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value, dualControl: e.target.value === 'car' })}>
              <option value="car">Car</option>
              <option value="scooter">Scooter</option>
            </Select>
            <Select label="Condition" value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
              <option value="excellent">Excellent</option>
              <option value="good">Good</option>
              <option value="fair">Fair</option>
              <option value="poor">Poor</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Manufacturer" placeholder="Maruti Suzuki" value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} required />
            <Input label="Model" placeholder="Swift" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Odometer (km)" type="number" value={form.odometerKm} onChange={(e) => setForm({ ...form, odometerKm: e.target.value })} />
            <Input label="Insurance Expiry" type="date" value={form.insuranceExpiry} onChange={(e) => setForm({ ...form, insuranceExpiry: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Add Vehicle</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
