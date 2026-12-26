/**
 * Centralized Asia/Kolkata (IST) date & time utilities for FirstGear.
 * Prevents UTC drift (e.g., new Date().toISOString().slice(0, 10) returning
 * yesterday's date between 12:00 AM and 05:30 AM IST).
 */

export const BUSINESS_TIMEZONE = 'Asia/Kolkata';

/** Returns today's calendar date in Asia/Kolkata as YYYY-MM-DD. */
export function getTodayIst(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Returns YYYY-MM-DD offset by `days` from today in Asia/Kolkata. */
export function addDaysIst(days: number, baseDate?: string): string {
  const base = baseDate || getTodayIst();
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/** Formats a date or ISO timestamp as DD MMM YYYY in Asia/Kolkata. */
export function formatDateIst(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00+05:30` : iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: BUSINESS_TIMEZONE,
  });
}

/** Formats an ISO timestamp as 12-hour AM/PM time in Asia/Kolkata. */
export function formatTimeIst(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: BUSINESS_TIMEZONE,
  });
}

/** Formats an ISO timestamp as DD MMM YYYY, hh:mm am/pm in Asia/Kolkata. */
export function formatDateTimeIst(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00+05:30` : iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: BUSINESS_TIMEZONE,
  });
}
