import React, { useEffect, useState } from 'react';
import { Download, FileUp, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { formatShortDate, labelize, studentApi } from '../studentApi';
import type { DocumentRecord } from '../../office/types';
import { SignaturePad } from '../../office/components/SignaturePad';
import '../../office/office.css';

export function StudentDocumentsPage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [docType, setDocType] = useState('id_proof');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = () => {
    if (!learnerId) return;
    setLoading(true);
    studentApi
      .getDocuments(learnerId)
      .then(setDocs)
      .catch((e: any) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [learnerId]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !learnerId) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      await studentApi.uploadDocument(learnerId, docType, title.trim() || file.name, file);
      setTitle('');
      setFile(null);
      setNotice('Document uploaded securely. Office staff will review and verify it.');
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveSignature = async (dataUrl: string) => {
    setError(null);
    try {
      await studentApi.saveSignature(learnerId, dataUrl, user?.name);
      setNotice('Digital enrollment signature saved securely.');
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const statusTone = (status: string) => {
    if (status === 'verified') return 'bg-emerald-50 text-emerald-700';
    if (status === 'rejected') return 'bg-rose-50 text-rose-700';
    if (status === 'received') return 'bg-teal-50 text-teal-700';
    return 'bg-slate-100 text-slate-600';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900 dark:text-white">Documents & Digital Signature</h1>
        <p className="text-sm text-slate-500">
          Files are stored privately and protected by your account. Staff verifies uploaded identity proofs.
        </p>
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleUpload}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900 space-y-3"
        >
          <h2 className="flex items-center gap-2 text-sm font-semibold text-navy-900 dark:text-white">
            <FileUp className="h-4 w-4 text-teal-600" /> Upload Document (PNG, JPG, WebP, PDF · max 5 MB)
          </h2>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Document Type</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            >
              <option value="id_proof">Identity Proof</option>
              <option value="address_proof">Address Proof</option>
              <option value="photo">Passport Photograph</option>
              <option value="existing_ll">Learner’s Licence</option>
              <option value="existing_dl">Existing Driving Licence</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Title (optional)</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Aadhaar Card (Demo)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
          </div>
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.pdf"
            required
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={!file || uploading}
            className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {uploading ? 'Uploading...' : 'Upload Document'}
          </button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-navy-900 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-teal-600" /> Digital Enrollment Signature
          </h2>
          <p className="mb-3 text-xs text-slate-500">Sign below using your mouse or finger on mobile.</p>
          <SignaturePad onSave={handleSaveSignature} />
        </div>
      </div>

      {/* Documents List */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-navy-800 dark:bg-navy-900">
        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading documents...</div>
        ) : docs.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">No documents uploaded yet.</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wider text-slate-500 dark:border-navy-800 dark:bg-navy-800/50">
              <tr>
                <th className="px-4 py-3">Document</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Uploaded</th>
                <th className="px-4 py-3">File / Signature</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {docs.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 font-medium text-navy-900 dark:text-white">{d.title}</td>
                  <td className="px-4 py-3">{labelize(d.docType)}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusTone(d.status)}`}>
                      {labelize(d.status)}
                    </span>
                    {d.status === 'rejected' && d.notes && (
                      <p className="mt-0.5 text-[11px] text-rose-600">Reason: {d.notes}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{formatShortDate(d.createdAt)}</td>
                  <td className="px-4 py-3">
                    {d.signatureDataUrl ? (
                      <img src={d.signatureDataUrl} alt="Signature" className="h-9 rounded border border-slate-200 bg-white" />
                    ) : d.hasFile ? (
                      <button
                        onClick={() => studentApi.downloadDocument(d.id, d.fileName || d.title).catch((e) => setError(e.message))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" /> Download
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">On file</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
