// Rules for UNCC student verification. UNC Charlotte moved student mail to @charlotte.edu;
// older accounts still receive mail at @uncc.edu, so both domains count.

import { normalizeEmail } from './authValidation.js';

export const UNCC_DOMAINS = ['charlotte.edu', 'uncc.edu'] as const;
export const CODE_LENGTH = 6;
const LOCAL_PART_PATTERN = /^[a-z0-9._%+-]+$/;

// Returns the cleaned-up address, or an error message.
export function validateUnccEmail(value: unknown): { value: string } | { error: string } {
  if (typeof value !== 'string' || value.trim() === '') {
    return { error: 'Enter your UNC Charlotte email address' };
  }
  const email = normalizeEmail(value);
  const at = email.lastIndexOf('@');
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);

  if (at <= 0 || email.length > 255 || !LOCAL_PART_PATTERN.test(local)) {
    return { error: 'Enter a valid email address' };
  }
  if (!(UNCC_DOMAINS as readonly string[]).includes(domain)) {
    return { error: 'Use your @charlotte.edu or @uncc.edu address' };
  }
  return { value: email };
}

// "123456" or " 123 456 " -> "123456"; anything that is not six digits -> null.
export function normalizeCode(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return null;
  }
  const code = String(value).replace(/\s/g, '');
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code) ? code : null;
}
