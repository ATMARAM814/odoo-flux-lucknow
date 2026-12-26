import { getToken } from "../../shared/api";
import type {
  ChargeSyncResult,
  Course,
  DemoUser,
  DocumentRecord,
  Enquiry,
  Enrollment,
  Invoice,
  Learner,
  LearnerOverview,
  OfficeSettings,
  OwnerReport,
  ParentLink,
  Payment,
  PayrollReport,
} from "./types";

let currentUserId = "U_ADMIN";

export function setApiUserId(userId: string): void {
  currentUserId = userId;
}

export function getApiUserId(): string {
  return currentUserId;
}

async function req<T>(
  path: string,
  options: RequestInit = {},
  idempotencyKey?: string
): Promise<T> {
  const headers = new Headers(options.headers || {});
  const sharedJwt = getToken() || sessionStorage.getItem("firstgear_jwt");
  if (sharedJwt && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${sharedJwt}`);
  } else if (!headers.has("Authorization")) {
    headers.set("X-User-Id", currentUserId);
  }
  if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const resp = await fetch(`/api/v1/office${path}`, { ...options, headers });
  if (!resp.ok) {
    let msg = `Request failed (${resp.status})`;
    try {
      const err = await resp.json();
      if (err?.message) msg = err.message;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return resp.json() as Promise<T>;
}

export const officeApi = {
  getHealth: () => req<{ status: string; mockPeers: boolean; demoDate: string }>("/health"),
  getDemoUsers: () => req<DemoUser[]>("/demo-users"),
  getSettings: () => req<OfficeSettings>("/settings"),
  updateSettings: (body: Partial<OfficeSettings>) =>
    req<OfficeSettings>("/settings", { method: "PATCH", body: JSON.stringify(body) }),

  // Enquiries
  listEnquiries: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return req<Enquiry[]>(`/enquiries${qs ? `?${qs}` : ""}`);
  },
  createEnquiry: (body: any) =>
    req<Enquiry>("/enquiries", { method: "POST", body: JSON.stringify(body) }),
  updateEnquiry: (id: string, body: any) =>
    req<Enquiry>(`/enquiries/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  requestTrial: (id: string, body: any) =>
    req<{ enquiry: Enquiry; booking: any }>(`/enquiries/${id}/request-trial`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  convertEnquiry: (id: string, body: any) =>
    req<Enrollment>(`/enquiries/${id}/convert`, { method: "POST", body: JSON.stringify(body) }),

  // Learners & Parent Links
  listLearners: (q = "") => req<Learner[]>(`/learners${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  createLearner: (body: any) =>
    req<Learner>("/learners", { method: "POST", body: JSON.stringify(body) }),
  getLearnerOverview: (id: string) => req<LearnerOverview>(`/learners/${id}/overview`),
  updateLearner: (id: string, body: any) =>
    req<Learner>(`/learners/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  listParentLinks: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return req<ParentLink[]>(`/parent-links${qs ? `?${qs}` : ""}`);
  },
  createParentLink: (body: any) =>
    req<ParentLink>("/parent-links", { method: "POST", body: JSON.stringify(body) }),

  // Courses
  listCourses: () => req<Course[]>("/courses"),
  createCourse: (body: any) =>
    req<Course>("/courses", { method: "POST", body: JSON.stringify(body) }),
  updateCourse: (id: string, body: any) =>
    req<Course>(`/courses/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  // Enrollments
  listEnrollments: (learnerId = "") =>
    req<Enrollment[]>(`/enrollments${learnerId ? `?learnerId=${encodeURIComponent(learnerId)}` : ""}`),
  createEnrollment: (body: any) =>
    req<Enrollment>("/enrollments", { method: "POST", body: JSON.stringify(body) }),

  // Documents & Signatures
  uploadDocument: (learnerId: string, docType: string, title: string, file: File) => {
    const fd = new FormData();
    fd.append("docType", docType);
    fd.append("title", title);
    fd.append("file", file);
    return req<DocumentRecord>(`/learners/${learnerId}/documents`, { method: "POST", body: fd });
  },
  verifyDocument: (
    docId: string,
    status: "received" | "verified" | "rejected",
    notes?: string,
    adminSignatureDataUrl?: string
  ) =>
    req<DocumentRecord>(`/documents/${docId}/verify`, {
      method: "PATCH",
      body: JSON.stringify({ status, notes, adminSignatureDataUrl }),
    }),
  saveSignature: (learnerId: string, signatureDataUrl: string, signerName?: string) =>
    req<DocumentRecord>(`/learners/${learnerId}/signature`, {
      method: "POST",
      body: JSON.stringify({ signatureDataUrl, signerName }),
    }),
  downloadDocumentFile: async (docId: string, fileName: string) => {
    const token = getToken();
    const authHeaders: Record<string, string> = token
      ? { Authorization: `Bearer ${token}` }
      : { "X-User-Id": currentUserId };
    const resp = await fetch(`/api/v1/office/documents/${docId}/file`, {
      headers: authHeaders,
    });
    if (!resp.ok) {
      let msg = `Download failed (${resp.status})`;
      try {
        const err = await resp.json();
        if (err?.message) msg = err.message;
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName || "document";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  // Billing & Payments
  listInvoices: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return req<Invoice[]>(`/invoices${qs ? `?${qs}` : ""}`);
  },
  createInvoice: (body: any) =>
    req<Invoice>("/invoices", { method: "POST", body: JSON.stringify(body) }),
  addInvoiceItem: (invoiceId: string, body: any) =>
    req<Invoice>(`/invoices/${invoiceId}/items`, { method: "POST", body: JSON.stringify(body) }),
  recordPayment: (invoiceId: string, body: any, idemKey: string) =>
    req<Payment>(`/invoices/${invoiceId}/payments`, { method: "POST", body: JSON.stringify(body) }, idemKey),
  sendPaymentReminder: (invoiceId: string) =>
    req<{ ok: boolean; notified: boolean; message: string }>(`/invoices/${invoiceId}/remind`, {
      method: "POST",
    }),
  syncCharges: () => req<ChargeSyncResult>("/charges/sync", { method: "POST", body: JSON.stringify({}) }),

  // Payroll & Owner Reports
  getPayroll: (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    return req<PayrollReport>(`/payroll?${qs}`);
  },
  getPayrollSummary: (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    return req<any>(`/payroll/summary?${qs}`);
  },
  updateInstructorRate: (instructorId: string, body: { newRatePaise: number; effectiveDate?: string; notes?: string }) =>
    req<any>(`/payroll/instructors/${encodeURIComponent(instructorId)}/rate`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  createInstructorPayout: (
    instructorId: string,
    body: { amountPaise: number; method: string; notes?: string },
    idemKey: string,
  ) =>
    req<any>(
      `/payroll/instructors/${encodeURIComponent(instructorId)}/payout`,
      { method: "POST", body: JSON.stringify(body) },
      idemKey,
    ),
  createPayrollRazorpayOrder: (
    instructorId: string,
    body: { amountPaise: number; notes?: string },
    idemKey: string,
  ) =>
    req<any>(
      `/payroll/instructors/${encodeURIComponent(instructorId)}/razorpay/create-order`,
      { method: "POST", body: JSON.stringify(body) },
      idemKey,
    ),
  verifyPayrollRazorpayPayment: (body: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }) =>
    req<any>(`/payroll/instructors/razorpay/verify`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updatePayoutStatus: (paymentId: string, body: { status: string; failureReason?: string }) =>
    req<any>(`/payroll/payments/${encodeURIComponent(paymentId)}/status`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  getMyEarnings: (instructorId?: string) =>
    req<any>(`/payroll/my-earnings${instructorId ? `?instructorId=${encodeURIComponent(instructorId)}` : ""}`),
  getOwnerReport: (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    return req<OwnerReport>(`/reports/owner?${qs}`);
  },
};
