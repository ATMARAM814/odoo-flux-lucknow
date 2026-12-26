import React, { useEffect, useState } from 'react';
import { Fuel, Plus } from 'lucide-react';
import { getTodayIst } from '../../../shared/dateUtils';
import { apiRequest } from '../../../shared/api';
import { formatDate, formatPaise } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, Input, LoadingState, Modal, PageHeader, Select, StatCard } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface FuelLog {
  id: string;
  vehicleId: string;
  expenseCategory: string;
  entryDate: string;
  fuelType: string | null;
  quantityLitres: number | null;
  totalCostPaise: number;
  odometerKm: number | null;
  vendor: string | null;
}

interface FleetCostRow {
  vehicleId: string;
  fuelPaise: number;
  servicePaise: number;
  otherPaise: number;
  totalPaise: number;
  breakdownCount: number;
}

interface VehicleInfo {
  id: string;
  registrationNumber: string;
}

export function FuelPage() {
  const toast = useToast();
  const [logs, setLogs] = useState<FuelLog[]>([]);
  const [costs, setCosts] = useState<FleetCostRow[]>([]);
  const [vehicleRegMap, setVehicleRegMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    vehicleId: 'V07',
    expenseCategory: 'fuel',
    entryDate: getTodayIst(),
    fuelType: 'petrol',
    quantityLitres: '20',
    unitPriceRupees: '105',
    totalRupees: '',
    odometerKm: '',
    vendor: 'IndianOil Baner',
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [l, c, v] = await Promise.all([
        apiRequest<FuelLog[]>('/support/fuel-logs'),
        apiRequest<FleetCostRow[]>('/support/fleet-costs'),
        apiRequest<VehicleInfo[]>('/support/vehicles'),
      ]);
      setLogs(l);
      setCosts(c);
      const map: Record<string, string> = {};
      for (const veh of v) map[veh.id] = veh.registrationNumber;
      setVehicleRegMap(map);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const totalFuel = costs.reduce((s, r) => s + r.fuelPaise, 0);
  const totalService = costs.reduce((s, r) => s + r.servicePaise, 0);
  const totalOther = costs.reduce((s, r) => s + r.otherPaise, 0);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const body: Record<string, unknown> = {
        vehicleId: form.vehicleId.toUpperCase(),
        expenseCategory: form.expenseCategory,
        entryDate: form.entryDate,
        vendor: form.vendor || null,
        odometerKm: form.odometerKm ? Number(form.odometerKm) : null,
      };
      if (form.expenseCategory === 'fuel' && !form.totalRupees) {
        body.fuelType = form.fuelType;
        body.quantityLitres = Number(form.quantityLitres);
        body.unitPricePaise = Math.round(Number(form.unitPriceRupees) * 100);
      } else {
        body.totalCostPaise = Math.round(Number(form.totalRupees || 0) * 100);
      }
      await apiRequest('/support/fuel-logs', { method: 'POST', body: JSON.stringify(body) });
      toast.push('Expense recorded', 'success');
      setOpen(false);
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to save expense', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Fuel & Vehicle Expenses"
        subtitle="Track fuel, repairs, and running costs across the entire fleet"
        actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Record Expense</Button>}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <StatCard label="Total Fuel" value={formatPaise(totalFuel)} icon={<Fuel className="h-5 w-5" />} tone="teal" />
        <StatCard label="Maintenance & Repairs" value={formatPaise(totalService)} tone="amber" />
        <StatCard label="Other Running Costs" value={formatPaise(totalOther)} tone="navy" />
      </div>

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading ? (
        <LoadingState />
      ) : (
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Date</th>
                    <th className="px-4 py-3 text-left">Vehicle</th>
                    <th className="px-4 py-3 text-left">Vehicle Number</th>
                    <th className="px-4 py-3 text-left">Category</th>
                    <th className="px-4 py-3 text-left">Details</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-3 text-xs tabular-nums">{formatDate(l.entryDate)}</td>
                      <td className="px-4 py-3 font-semibold">{l.vehicleId}</td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                        {vehicleRegMap[l.vehicleId] || '—'}
                      </td>
                      <td className="px-4 py-3"><Badge tone={l.expenseCategory === 'fuel' ? 'teal' : 'slate'}>{l.expenseCategory}</Badge></td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {l.fuelType ? `${l.quantityLitres ?? ''}L ${l.fuelType}` : l.vendor || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatPaise(l.totalCostPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      <Modal open={open} title="Record Fuel / Vehicle Expense" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Vehicle ID" value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })} required />
            <Select label="Category" value={form.expenseCategory} onChange={(e) => setForm({ ...form, expenseCategory: e.target.value })}>
              <option value="fuel">Fuel</option>
              <option value="repair">Repair</option>
              <option value="maintenance">Maintenance</option>
              <option value="wash">Wash</option>
              <option value="toll">Toll</option>
              <option value="other">Other</option>
            </Select>
          </div>
          <Input label="Date" type="date" value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} required />
          {form.expenseCategory === 'fuel' ? (
            <div className="grid grid-cols-3 gap-2">
              <Select label="Fuel" value={form.fuelType} onChange={(e) => setForm({ ...form, fuelType: e.target.value })}>
                <option value="petrol">Petrol</option>
                <option value="diesel">Diesel</option>
                <option value="cng">CNG</option>
                <option value="ev">EV</option>
              </Select>
              <Input label="Litres" type="number" step="0.1" value={form.quantityLitres} onChange={(e) => setForm({ ...form, quantityLitres: e.target.value })} />
              <Input label="₹ / Litre" type="number" step="0.1" value={form.unitPriceRupees} onChange={(e) => setForm({ ...form, unitPriceRupees: e.target.value })} />
            </div>
          ) : (
            <Input label="Total Cost (₹)" type="number" min="0" value={form.totalRupees} onChange={(e) => setForm({ ...form, totalRupees: e.target.value })} required />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save Expense</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
