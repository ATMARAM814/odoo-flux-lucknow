import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FileText, Plus, Upload } from 'lucide-react';
import { apiRequest, getToken } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDate } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, Input, LoadingState, Modal, PageHeader, Select } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface VehicleDoc {
  id: string;
  vehicleId: string;
  docType: string;
  title: string;
  documentNumber: string | null;
  expiryDate: string | null;
  expiryState: 'valid' | 'expiring_soon' | 'expired' | 'unknown';
  daysUntilExpiry: number | null;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  fileName: string | null;
  isSynthetic: boolean;
}

export function DocumentsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [docs, setDocs] = useState<VehicleDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    vehicleId: 'V01',
    docType: 'insurance',
    title: '',
    documentNumber: '',
    expiryDate: '',
  });

  const canManage = user?.role === 'admin' || user?.role === 'staff';

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = stateFilter ? `?expiryState=${stateFilter}` : '';
      setDocs(await apiRequest<VehicleDoc[]>(`/support/documents${qs}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [stateFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (file) {
        const fd = new FormData();
        fd.append('vehicleId', form.vehicleId);
        fd.append('docType', form.docType);
        fd.append('title', form.title);
        if (form.documentNumber) fd.append('documentNumber', form.documentNumber);
        if (form.expiryDate) fd.append('expiryDate', form.expiryDate);
        fd.append('file', file);
        await apiRequest('/support/documents/upload', { method: 'POST', body: fd });
      } else {
        await apiRequest('/support/documents', {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            expiryDate: form.expiryDate || null,
          }),
        });
      }
      toast.push('Document saved', 'success');
      setOpen(false);
      setFile(null);
      setForm({ vehicleId: 'V01', docType: 'insurance', title: '', documentNumber: '', expiryDate: '' });
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to save document', 'error');
    }
  };

  const verify = async (id: string, status: 'verified' | 'rejected') => {
    try {
      await apiRequest(`/support/documents/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ verificationStatus: status }),
      });
      toast.push(`Marked ${status}`, 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to update', 'error');
    }
  };

  const downloadFile = async (doc: VehicleDoc) => {
    const res = await fetch(`/api/v1/support/documents/${doc.id}/file`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) return toast.push('File not available', 'error');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName || doc.id;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader
        title="Vehicle Documents"
        subtitle="RC, insurance, PUC, permits & fitness certificates · Automated expiry reminders (synthetic demo docs)"
        actions={
          canManage && (
            <Button onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> Add / Upload Document
            </Button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { k: '', l: 'All' },
          { k: 'expired', l: 'Expired' },
          { k: 'expiring_soon', l: 'Expiring ≤ 30d' },
          { k: 'valid', l: 'Valid' },
        ].map((t) => (
          <Button key={t.k} size="sm" variant={stateFilter === t.k ? 'primary' : 'outline'} onClick={() => setStateFilter(t.k)}>
            {t.l}
          </Button>
        ))}
      </div>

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
                  <th className="px-4 py-3 text-left">Document</th>
                  <th className="px-4 py-3 text-left">Number</th>
                  <th className="px-4 py-3 text-left">Expiry</th>
                  <th className="px-4 py-3 text-left">Verification</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 font-semibold">{d.vehicleId}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 text-teal-600" /> {d.title}
                      </p>
                      <p className="text-xs uppercase text-slate-500">{d.docType}</p>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-xs">{d.documentNumber || '—'}</td>
                    <td className="px-4 py-3">
                      <p className="text-xs tabular-nums">{formatDate(d.expiryDate)}</p>
                      <Badge tone={d.expiryState === 'expired' ? 'rose' : d.expiryState === 'expiring_soon' ? 'amber' : 'emerald'}>
                        {d.expiryState === 'expired'
                          ? `Expired (${Math.abs(d.daysUntilExpiry || 0)}d ago)`
                          : d.expiryState === 'expiring_soon'
                          ? `${d.daysUntilExpiry}d left`
                          : 'Valid'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={d.verificationStatus === 'verified' ? 'emerald' : d.verificationStatus === 'rejected' ? 'rose' : 'amber'}>
                        {d.verificationStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5">
                      {d.fileName && (
                        <Button size="sm" variant="ghost" onClick={() => downloadFile(d)} title="Download">
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {canManage && d.verificationStatus !== 'verified' && (
                        <Button size="sm" variant="outline" onClick={() => verify(d.id, 'verified')}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Verify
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

      <Modal open={open} title="Add or Upload Vehicle Document" onClose={() => setOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Vehicle ID" value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value.toUpperCase() })} required />
            <Select label="Type" value={form.docType} onChange={(e) => setForm({ ...form, docType: e.target.value })}>
              <option value="rc">Registration (RC)</option>
              <option value="insurance">Insurance</option>
              <option value="puc">PUC</option>
              <option value="permit">Permit</option>
              <option value="fitness">Fitness</option>
            </Select>
          </div>
          <Input label="Title" placeholder="Insurance Renewal 2026" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Document Number" value={form.documentNumber} onChange={(e) => setForm({ ...form, documentNumber: e.target.value })} />
            <Input label="Expiry Date" type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} />
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Attachment (optional synthetic file)</span>
            <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-navy-700 p-3">
              <Upload className="h-4 w-4 text-slate-400" />
              <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs" />
            </div>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save Document</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
