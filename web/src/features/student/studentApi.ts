import { apiRequest, getToken } from '../../shared/api';
import { opsApi } from '../operations/api';
import type { DocumentRecord, Enrollment, Invoice, Learner } from '../office/types';

export interface StudentBalance {
  enrollmentId?: string | null;
  learnerId?: string | null;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  govtFeePaise: number;
  invoiceCount: number;
  hasPendingDues: boolean;
}

export interface StudentAlert {
  id: string;
  recipientUserId?: string;
  alertType?: string;
  message?: string;
  text?: string;
  dueAt?: string;
  isRead?: boolean;
  read?: boolean;
  createdAt?: string;
}

export const studentApi = {
  // --- Office Module (real JWT auth, strict learner ownership) ---
  getProfile: (learnerId: string) => apiRequest<Learner>(`/office/learners/${learnerId}`),
  updateProfile: (
    learnerId: string,
    body: {
      email?: string;
      address?: string;
      pickupLocation?: string;
      preferredTime?: string;
      instructorPreference?: string;
    },
  ) =>
    apiRequest<Learner>(`/office/learners/${learnerId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getEnrollments: (learnerId: string) =>
    apiRequest<Enrollment[]>(`/office/enrollments?learnerId=${encodeURIComponent(learnerId)}`),
  getDocuments: (learnerId: string) =>
    apiRequest<DocumentRecord[]>(`/office/learners/${learnerId}/documents`),
  uploadDocument: (learnerId: string, docType: string, title: string, file: File) => {
    const fd = new FormData();
    fd.append('docType', docType);
    fd.append('title', title);
    fd.append('file', file);
    return apiRequest<DocumentRecord>(`/office/learners/${learnerId}/documents`, {
      method: 'POST',
      body: fd,
    });
  },
  saveSignature: (learnerId: string, signatureDataUrl: string, signerName?: string) =>
    apiRequest<DocumentRecord>(`/office/learners/${learnerId}/signature`, {
      method: 'POST',
      body: JSON.stringify({ signatureDataUrl, signerName }),
    }),
  downloadDocument: async (docId: string, fileName: string) => {
    const token = getToken();
    const res = await fetch(`/api/v1/office/documents/${docId}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'document';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  getInvoices: (learnerId: string) =>
    apiRequest<Invoice[]>(`/office/invoices?learnerId=${encodeURIComponent(learnerId)}`),
  getBalance: (learnerId: string) =>
    apiRequest<StudentBalance>(`/office/balance?learnerId=${encodeURIComponent(learnerId)}`),
  payInvoice: (
    invoiceId: string,
    body: { amountPaise: number; method: 'upi' | 'card' | 'cash'; reference?: string; notes?: string },
    idempotencyKey: string,
  ) =>
    apiRequest<any>(`/office/invoices/${invoiceId}/pay`, {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey,
    }),
  createRazorpayOrder: (invoiceId: string, amountPaise: number, idempotencyKey: string) =>
    apiRequest<{
      keyId: string;
      orderId: string;
      amountPaise: number;
      currency: string;
      mode: string;
      invoiceId: string;
      invoiceNumber: string;
      learnerName: string;
      learnerEmail?: string | null;
      learnerPhone?: string | null;
      businessName: string;
    }>('/office/payments/razorpay/create-order', {
      method: 'POST',
      body: JSON.stringify({ invoiceId, amountPaise }),
      idempotencyKey,
    }),
  verifyRazorpayPayment: (body: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }) =>
    apiRequest<{
      status: string;
      duplicate?: boolean;
      message?: string;
      payment?: any;
      invoice?: Invoice;
    }>('/office/payments/razorpay/verify', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  searchParents: (q: string) =>
    apiRequest<{ userId: string; name: string; email: string; phone?: string | null }[]>(
      `/office/parents/search?q=${encodeURIComponent(q)}`,
    ),
  listParentLinks: () =>
    apiRequest<{
      id: string;
      parentUserId: string;
      learnerId: string;
      parentName: string;
      parentPhone?: string | null;
      relationshipLabel: string;
      verified: boolean;
      createdAt: string;
    }[]>('/office/parent-links'),
  sendParentLinkRequest: (parentUserId: string, relationshipLabel = 'Guardian') =>
    apiRequest<any>('/office/parent-links/request', {
      method: 'POST',
      body: JSON.stringify({ parentUserId, relationshipLabel }),
    }),
  removeParentLink: (linkId: string) =>
    apiRequest<{ status: string; id: string }>(`/office/parent-links/${encodeURIComponent(linkId)}`, {
      method: 'DELETE',
    }),

  // --- Operations Module (reused directly) ---
  getUsage: opsApi.getUsage,
  getProgress: opsApi.getProgress,
  getLessons: (learnerId: string) => opsApi.listLessons({ learnerId }),
  getSlots: opsApi.getSlots,
  createBooking: opsApi.createBooking,
  cancelLesson: opsApi.cancelLesson,
  rescheduleLesson: opsApi.rescheduleLesson,
  listInstructors: opsApi.listInstructors,
  listVehicles: opsApi.listVehicles,

  // --- Support Module (licences, mock tests, readiness, alerts) ---
  getLicenceSummary: (learnerId: string) =>
    apiRequest<any>(`/support/summary/${encodeURIComponent(learnerId)}`),
  getAlerts: () => apiRequest<StudentAlert[]>('/support/alerts'),
  markAlertRead: (alertId: string) =>
    apiRequest<any>(`/support/alerts/${alertId}/read`, { method: 'PATCH' }),
};

export function formatINR(paise: number | null | undefined): string {
  const val = (paise ?? 0) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: val % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(val);
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00+05:30` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export function formatDateTimeIST(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00+05:30` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export function formatTimeRange(start?: string | null, end?: string | null): string {
  if (!start) return '—';
  const s = new Date(start);
  const e = end ? new Date(end) : null;
  if (Number.isNaN(s.getTime())) return start;
  const tf = (dt: Date) =>
    dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  return e && !Number.isNaN(e.getTime()) ? `${tf(s)} – ${tf(e)}` : tf(s);
}

export function labelize(raw?: string | null): string {
  if (!raw) return '—';
  return raw.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}
