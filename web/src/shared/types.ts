export type UserRole = 'admin' | 'staff' | 'instructor' | 'learner' | 'parent' | 'mechanic';

export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  learnerId: string | null;
  instructorId: string | null;
  linkedLearnerIds: string[];
}

export interface ApiErrorShape {
  code: string;
  message: string;
}

export interface DemoAccount {
  email: string;
  name: string;
  role: UserRole;
  learnerId: string | null;
  instructorId: string | null;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  staff: 'Office Staff',
  instructor: 'Instructor',
  learner: 'Student',
  parent: 'Parent',
  mechanic: 'Maintenance Staff',
};

export function formatPaise(paise: number | null | undefined): string {
  const val = (paise ?? 0) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: val % 1 === 0 ? 0 : 2,
  }).format(val);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}
