import React, { useEffect, useState } from 'react';
import { Plus, ShieldAlert } from 'lucide-react';
import { addDaysIst } from '../../../shared/dateUtils';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDateTime, formatPaise } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, Input, LoadingState, Modal, PageHeader } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface TrafficFine {
  id: string;
  vehicleId: string;
  registrationNumber: string;
  fineDatetime: string;
  reason: string;
  amountPaise: number;
  referenceNumber: string;
  status: string;
  driverLookupStatus: 'matched' | 'ambiguous' | 'unknown';
  matchedLessonId: string | null;
  actualDriverName: string | null;
  matchedInstructorName: string | null;
  needsManualReview: boolean;
  reviewNotes: string | null;
  reportedByUserId: string | null;
  reportedByName: string | null;
}

export function FinesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canReport = user?.role === 'instructor';
  const canManageStatus = user?.role === 'admin';
  const [fines, setFines] = useState<TrafficFine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    vehicleId: 'V07',
    fineDatetime: addDaysIst(-4),
    reason: 'Red light jump',
    amountRupees: '1000',
    referenceNumber: `PN-CH-${Math.floor(Math.random() * 9000 + 1000)}`,
    driverName: '',
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setFines(await apiRequest<TrafficFine[]>('/support/fines'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load fines');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      apiRequest<TrafficFine[]>('/support/fines').then(setFines).catch(() => {});
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<TrafficFine>('/support/fines', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: form.vehicleId.toUpperCase(),
          fineDatetime: `${form.fineDatetime}T12:00:00+05:30`,
          reason: form.reason,
          amountPaise: Math.round((Number(form.amountRupees) || 0) * 100),
          referenceNumber: form.referenceNumber,
          driverName: form.driverName.trim() || undefined,
        }),
      });
      toast.push(
        res.needsManualReview
          ? (res.actualDriverName
              ? `Fine saved — reported driver: ${res.actualDriverName} (manual review)`
              : 'Fine saved — driver unclear, flagged for manual review')
          : `Fine matched to recorded driver: ${res.actualDriverName}`,
        res.needsManualReview ? 'info' : 'success',
      );
      setOpen(false);
      setForm((prev) => ({
        ...prev,
        driverName: '',
        referenceNumber: `PN-CH-${Math.floor(Math.random() * 9000 + 1000)}`,
      }));
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to record fine', 'error');
    }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      await apiRequest(`/support/fines/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.push(`Fine marked ${status}`, 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to update', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Traffic Fine Management"
        subtitle={
          canReport
            ? 'Report traffic challans and track only your own submitted fines'
            : 'All traffic fines reported by instructors (synced in real time)'
        }
        actions={canReport ? <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Report Fine</Button> : undefined}
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading ? (
        <LoadingState />
      ) : fines.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-500">No traffic fines recorded yet.</Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-fixed">
              <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className={`${canReport ? 'w-[20%]' : 'w-[17%]'} px-4 py-3 text-left`}>Ref / Vehicle</th>
                  <th className={`${canReport ? 'w-[24%]' : 'w-[19%]'} px-4 py-3 text-left`}>Date &amp; Reason</th>
                  {!canReport && (
                    <th className="w-[16%] px-4 py-3 text-left">Reported By</th>
                  )}
                  <th className={`${canReport ? 'w-[26%]' : 'w-[21%]'} px-4 py-3 text-left`}>Driver Lookup</th>
                  <th className="w-[12%] px-4 py-3 text-right">Amount</th>
                  <th className={`${canReport ? 'w-[18%]' : 'w-[15%]'} px-4 py-3 text-center`}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                {fines.map((f) => (
                  <tr key={f.id} className="align-middle">
                    <td className="px-4 py-3">
                      <p className="font-semibold flex items-center gap-1.5"><ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" /> {f.referenceNumber}</p>
                      <p className="text-xs text-slate-500">{f.vehicleId} · {f.registrationNumber}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{f.reason}</p>
                      <p className="text-xs text-slate-500 tabular-nums">{formatDateTime(f.fineDatetime)}</p>
                    </td>
                    {!canReport && (
                      <td className="px-4 py-3 text-xs font-medium text-navy-900 dark:text-white">
                        {f.reportedByName || '—'}
                      </td>
                    )}
                    <td className="px-4 py-3 text-xs">
                      {f.driverLookupStatus === 'matched' ? (
                        <div>
                          <Badge tone="emerald">Matched ({f.matchedLessonId})</Badge>
                          <p className="mt-1">Driver: <b>{f.actualDriverName}</b> · Inst: {f.matchedInstructorName}</p>
                        </div>
                      ) : (
                        <div>
                          <Badge tone="amber">Manual Review Required</Badge>
                          {f.actualDriverName && (
                            <p className="mt-1">Driver: <b>{f.actualDriverName}</b></p>
                          )}
                          <p className="mt-0.5 text-slate-500">{f.reviewNotes || f.driverLookupStatus}</p>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatPaise(f.amountPaise)}</td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex flex-col items-center gap-1.5">
                        <Badge tone={f.status === 'paid' ? 'emerald' : 'rose'}>
                          {f.status === 'paid' ? 'Paid' : 'Unpaid'}
                        </Badge>
                        {canManageStatus && f.status !== 'paid' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => updateStatus(f.id, 'paid')}
                          >
                            Mark Paid
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={open} title="Add Traffic Fine" onClose={() => setOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Vehicle ID" value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })} required />
            <Input label="Challan Reference" value={form.referenceNumber} onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })} required />
          </div>
          <Input label="Fine Date" type="date" value={form.fineDatetime} onChange={(e) => setForm({ ...form, fineDatetime: e.target.value })} required />
          <Input
            label="Who is Driving Vehicle?"
            placeholder="e.g. Rahul Sharma (Learner) or Ramesh Joshi (Instructor)"
            value={form.driverName}
            onChange={(e) => setForm({ ...form, driverName: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required />
            <Input label="Amount (₹)" type="number" min="0" value={form.amountRupees} onChange={(e) => setForm({ ...form, amountRupees: e.target.value })} required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save Fine</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
