// Reusable strict email & Indian phone validation helpers

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Returns an error message string if invalid, or '' when valid.
 * Accepts Gmail, Outlook, Yahoo, institutional (.edu/.ac.in), and custom-domain emails.
 */
export function validateEmail(raw: string, required = true): string {
  const email = normalizeEmail(raw);
  if (!email) {
    return required ? 'Email address is required.' : '';
  }
  if (/\s/.test(email)) {
    return 'Please enter a valid email address.';
  }
  const atParts = email.split('@');
  if (atParts.length !== 2) {
    return 'Please enter a valid email address.';
  }
  const [local, domain] = atParts;
  if (!local || !domain || local.length > 64 || domain.length > 255) {
    return 'Please enter a valid email address.';
  }
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return 'Please enter a valid email address.';
  }
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..') || !domain.includes('.')) {
    return 'Please enter a valid email address.';
  }
  if (!EMAIL_RE.test(email)) {
    return 'Please enter a valid email address.';
  }
  return '';
}

export function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

export function validateIndianPhone(raw: string): string {
  const digits = normalizeIndianPhone(raw);
  if (!digits) return 'Mobile number is required.';
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return 'Please enter a valid 10-digit Indian mobile number.';
  }
  return '';
}
