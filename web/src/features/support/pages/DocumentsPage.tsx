import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, Eye, FileText, Search, Upload } from 'lucide-react';
import { addDaysIst } from '../../../shared/dateUtils';
import { apiRequest, getToken } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDate } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, Input, LoadingState, Modal, PageHeader, Select } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';
import { Vehicle } from '../types';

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
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [docs, setDocs] = useState<VehicleDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');

  // Active modals bound to a specific vehicle
  const [uploadVehicle, setUploadVehicle] = useState<Vehicle | null>(null);
  const [viewVehicle, setViewVehicle] = useState<Vehicle | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ doc: VehicleDoc; url: string; mime: string; text?: string } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    docType: 'rc',
    title: '',
    documentNumber: '',
    expiryDate: '',
  });

  const canManage = user?.role === 'admin' || user?.role === 'staff';

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [vList, dList] = await Promise.all([
        apiRequest<Vehicle[]>('/support/vehicles'),
        apiRequest<VehicleDoc[]>('/support/documents'),
      ]);
      setVehicles(vList);
      setDocs(dList);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load vehicle documents');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const docsByVehicle = useMemo(() => {
    const map: Record<string, VehicleDoc[]> = {};
    for (const d of docs) {
      if (!map[d.vehicleId]) map[d.vehicleId] = [];
      map[d.vehicleId].push(d);
    }
    return map;
  }, [docs]);

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (typeFilter && v.vehicleType !== typeFilter) return false;
      if (q) {
        return (
          v.id.toLowerCase().includes(q) ||
          v.registrationNumber.toLowerCase().includes(q) ||
          v.manufacturer.toLowerCase().includes(q) ||
          v.model.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [vehicles, typeFilter, search]);

  const openUploadFor = (vehicle: Vehicle) => {
    setUploadVehicle(vehicle);
    setFile(null);
    setForm({
      docType: 'rc',
      title: `${vehicle.id} RC Book`,
      documentNumber: '',
      expiryDate: '',
    });
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadVehicle) return;
    setSubmitting(true);
    try {
      if (file) {
        const fd = new FormData();
        fd.append('vehicleId', uploadVehicle.id);
        fd.append('docType', form.docType);
        fd.append('title', form.title.trim());
        if (form.documentNumber.trim()) fd.append('documentNumber', form.documentNumber.trim());
        if (form.expiryDate) fd.append('expiryDate', form.expiryDate);
        fd.append('file', file);
        await apiRequest('/support/documents/upload', { method: 'POST', body: fd });
      } else {
        await apiRequest('/support/documents', {
          method: 'POST',
          body: JSON.stringify({
            vehicleId: uploadVehicle.id,
            docType: form.docType,
            title: form.title.trim(),
            documentNumber: form.documentNumber.trim() || null,
            expiryDate: form.expiryDate || null,
          }),
        });
      }
      toast.push(`Document added for ${uploadVehicle.id}`, 'success');
      setUploadVehicle(null);
      setFile(null);
      await load();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : 'Failed to upload document', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const verifyDoc = async (id: string, status: 'verified' | 'rejected') => {
    try {
      await apiRequest(`/support/documents/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ verificationStatus: status }),
      });
      toast.push(`Document marked ${status}`, 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to update status', 'error');
    }
  };

  const openPreview = async (doc: VehicleDoc) => {
    setPreviewLoading(true);
    try {
      const token = getToken();
      const res = await fetch(`/api/v1/support/documents/${doc.id}/file`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        toast.push('No file attached for this document', 'error');
        return;
      }
      const blob = await res.blob();
      const mime = blob.type || 'application/octet-stream';
      const url = URL.createObjectURL(blob);
      const text = mime.startsWith('text/') ? await blob.text() : undefined;
      setPreviewDoc({ doc, url, mime, text });
    } catch {
      toast.push('Failed to load document preview', 'error');
    } finally {
      setPreviewLoading(false);
    }
  };

  const closePreview = () => {
    if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
    setPreviewDoc(null);
  };

  const downloadFile = async (doc: VehicleDoc) => {
    const token = getToken();
    const res = await fetch(`/api/v1/support/documents/${doc.id}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return toast.push('No file attached for this document', 'error');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName || doc.id;
    a.click();
    URL.revokeObjectURL(url);
  };

  const viewedDocs = viewVehicle ? docsByVehicle[viewVehicle.id] || [] : [];

  return (
    <div>
      <PageHeader
        title="Vehicle Documents"
        subtitle="Vehicle-wise RC, insurance, PUC, permits & fitness certificates — every vehicle added in Fleet appears automatically"
      />

      <Card className="p-4 mb-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              placeholder="Search vehicle ID, registration, make or model..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-navy-700 bg-white dark:bg-navy-950 pl-9 pr-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div className="flex gap-2">
            {[
              { k: '', l: 'All' },
              { k: 'car', l: 'Cars' },
              { k: 'scooter', l: 'Scooters' },
            ].map((t) => (
              <Button key={t.k} size="sm" variant={typeFilter === t.k ? 'primary' : 'outline'} onClick={() => setTypeFilter(t.k)}>
                {t.l}
              </Button>
            ))}
          </div>
        </div>
      </Card>

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading ? (
        <LoadingState label="Loading vehicles & documents..." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-navy-800/60 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-left">Vehicle</th>
                  <th className="px-4 py-3 text-left">Registration</th>
                  <th className="px-4 py-3 text-left">Type</th>
                  <th className="px-4 py-3 text-left">Documents</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-800">
                {filteredVehicles.map((v) => {
                  const vDocs = docsByVehicle[v.id] || [];
                  const expired = vDocs.filter((d) => d.expiryState === 'expired').length;
                  const expiring = vDocs.filter((d) => d.expiryState === 'expiring_soon').length;
                  return (
                    <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-navy-800/30">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy-900 dark:text-white">{v.id} · {v.manufacturer} {v.model}</p>
                        <p className="text-xs text-slate-500 capitalize">{v.status.replace('_', ' ')}</p>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-xs text-slate-700 dark:text-slate-300">{v.registrationNumber}</td>
                      <td className="px-4 py-3 capitalize text-xs">{v.vehicleType}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={vDocs.length === 0 ? 'slate' : 'teal'}>
                            {vDocs.length} doc{vDocs.length === 1 ? '' : 's'}
                          </Badge>
                          {expired > 0 && <Badge tone="rose">{expired} expired</Badge>}
                          {expiring > 0 && <Badge tone="amber">{expiring} expiring</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <Button size="sm" variant="outline" onClick={() => setViewVehicle(v)}>
                          <Eye className="h-3.5 w-3.5" /> View Documents
                        </Button>
                        {canManage && (
                          <Button size="sm" onClick={() => openUploadFor(v)}>
                            <Upload className="h-3.5 w-3.5" /> Upload Documents
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* View Documents Modal (specific vehicle) */}
      <Modal
        open={Boolean(viewVehicle)}
        title={viewVehicle ? `Documents · ${viewVehicle.id} (${viewVehicle.manufacturer} ${viewVehicle.model})` : 'Documents'}
        onClose={() => setViewVehicle(null)}
        wide
      >
        {viewVehicle && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Registration: <b className="text-navy-900 dark:text-white">{viewVehicle.registrationNumber}</b></span>
              {canManage && (
                <Button
                  size="sm"
                  onClick={() => {
                    const v = viewVehicle;
                    setViewVehicle(null);
                    openUploadFor(v);
                  }}
                >
                  <Upload className="h-3.5 w-3.5" /> Upload Document
                </Button>
              )}
            </div>

            {viewedDocs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-navy-700 p-8 text-center text-sm text-slate-500">
                No documents uploaded for <b>{viewVehicle.id}</b> yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {viewedDocs.map((d) => (
                  <div
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-navy-800 p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium flex items-center gap-1.5 text-navy-900 dark:text-white">
                        <FileText className="h-4 w-4 text-teal-600" /> {d.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        <span className="uppercase">{d.docType}</span>
                        {d.documentNumber ? ` · No: ${d.documentNumber}` : ''}
                        {d.expiryDate ? ` · Exp: ${formatDate(d.expiryDate)}` : ''}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <Badge tone={d.expiryState === 'expired' ? 'rose' : d.expiryState === 'expiring_soon' ? 'amber' : 'emerald'}>
                          {d.expiryState === 'expired'
                            ? `Expired (${Math.abs(d.daysUntilExpiry || 0)}d ago)`
                            : d.expiryState === 'expiring_soon'
                            ? `${d.daysUntilExpiry}d left`
                            : d.expiryState === 'valid'
                            ? 'Valid'
                            : 'No expiry'}
                        </Badge>
                        <Badge tone={d.verificationStatus === 'verified' ? 'emerald' : d.verificationStatus === 'rejected' ? 'rose' : 'amber'}>
                          {d.verificationStatus}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {d.fileName && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => openPreview(d)} loading={previewLoading} title="Preview file">
                            <Eye className="h-3.5 w-3.5" /> Preview
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => downloadFile(d)} title="Download file">
                            <Download className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                      {canManage && d.verificationStatus !== 'verified' && (
                        <Button size="sm" variant="outline" onClick={() => verifyDoc(d.id, 'verified')}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* In-App Document Preview Modal */}
      <Modal
        open={Boolean(previewDoc)}
        title={previewDoc ? `Preview · ${previewDoc.doc.title}` : 'Preview'}
        onClose={closePreview}
        wide
      >
        {previewDoc && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>File: <b className="text-navy-900 dark:text-white">{previewDoc.doc.fileName}</b> ({previewDoc.mime})</span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => downloadFile(previewDoc.doc)}>
                  <Download className="h-3.5 w-3.5" /> Download
                </Button>
                {canManage && previewDoc.doc.verificationStatus !== 'verified' && (
                  <Button
                    size="sm"
                    onClick={async () => {
                      await verifyDoc(previewDoc.doc.id, 'verified');
                      closePreview();
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verify Document
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-950 overflow-hidden min-h-[300px] flex items-center justify-center">
              {previewDoc.mime.startsWith('image/') ? (
                <img src={previewDoc.url} alt={previewDoc.doc.title} className="max-h-[65vh] w-auto object-contain" />
              ) : previewDoc.mime === 'application/pdf' ? (
                <iframe src={previewDoc.url} title={previewDoc.doc.title} className="w-full h-[65vh]" />
              ) : previewDoc.text !== undefined ? (
                <pre className="w-full max-h-[65vh] overflow-auto p-4 text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap">{previewDoc.text}</pre>
              ) : (
                <div className="p-8 text-center text-sm text-slate-500">
                  Inline preview isn&apos;t supported for <code>{previewDoc.mime}</code>. Use the Download button above to open it.
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Upload Document Modal (locked to selected vehicle) */}
      <Modal
        open={Boolean(uploadVehicle)}
        title={uploadVehicle ? `Upload Document · ${uploadVehicle.id} (${uploadVehicle.registrationNumber})` : 'Upload Document'}
        onClose={() => setUploadVehicle(null)}
      >
        <form onSubmit={handleUpload} className="space-y-3">
          <Select
            label="Document Type"
            value={form.docType}
            onChange={(e) => {
              const dt = e.target.value;
              const labels: Record<string, string> = {
                rc: 'RC Book',
                insurance: 'Insurance Policy',
                puc: 'PUC Certificate',
                permit: 'Permit',
                fitness: 'Fitness Certificate',
              };
              setForm({
                ...form,
                docType: dt,
                title: uploadVehicle ? `${uploadVehicle.id} ${labels[dt] || dt.toUpperCase()}` : form.title,
              });
            }}
          >
            <option value="rc">Registration Certificate (RC)</option>
            <option value="insurance">Insurance</option>
            <option value="puc">PUC Certificate</option>
            <option value="permit">Permit</option>
            <option value="fitness">Fitness Certificate</option>
          </Select>
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Document Number" placeholder="MH12-..." value={form.documentNumber} onChange={(e) => setForm({ ...form, documentNumber: e.target.value })} />
            <Input
              label="Expiry Date"
              type="date"
              min={addDaysIst(1)}
              value={form.expiryDate}
              onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
            />
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Document File (PDF / Image)</span>
            <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-navy-700 p-3">
              <Upload className="h-4 w-4 text-slate-400" />
              <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs w-full" />
            </div>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setUploadVehicle(null)}>Cancel</Button>
            <Button type="submit" loading={submitting}>Save Document</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
