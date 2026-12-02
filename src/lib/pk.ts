/**
 * Pakistani phone numbers and CNIC. Shared by the forms (format while typing,
 * show the error) and the server (normalise + refuse). Stored as digits only:
 * mobile 03XXXXXXXXX, CNIC 13 digits.
 */
import { z } from 'zod';

export const MOBILE_HINT = '03XX-XXXXXXX';
export const MOBILE_ERROR = 'Enter a Pakistani mobile number: 03XX-XXXXXXX (11 digits).';
export const PHONE_ERROR = 'Enter a Pakistani mobile (03XX-XXXXXXX) or landline with area code (042-XXXXXXXX).';
export const CNIC_HINT = 'XXXXX-XXXXXXX-X';
export const CNIC_ERROR = 'CNIC must be 13 digits: XXXXX-XXXXXXX-X.';

const onlyDigits = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '');

/** +92 300 1234567, 0092…, 92…, 300… → 03001234567. Anything else: its digits, unchanged. */
export function normalizePkPhone(v: string | null | undefined): string {
  let d = onlyDigits(v);
  if (d.startsWith('0092')) d = `0${d.slice(4)}`;
  else if (d.startsWith('92') && d.length >= 11 && d.length <= 12) d = `0${d.slice(2)}`;
  else if (d.length === 10 && d.startsWith('3')) d = `0${d}`;
  return d;
}

/** 03XXXXXXXXX: mobile networks use 030x–034x (incl. 0355 SCOM). */
export function isPkMobile(v: string | null | undefined): boolean {
  return /^03[0-5]\d{8}$/.test(normalizePkPhone(v));
}

/** Mobile, or landline with area code: 0 + 2–4 digit code + local number, 10–11 digits, not 03x. */
export function isPkPhone(v: string | null | undefined): boolean {
  const d = normalizePkPhone(v);
  return isPkMobile(d) || /^0[1-24-9]\d{8,9}$/.test(d);
}

/** "0300-1234567" (mobile) while typing; other numbers are left as digits. */
export function formatPkPhone(v: string | null | undefined): string {
  const raw = v ?? '';
  // Keep a leading + while the user types an international form.
  if (/^\s*\+/.test(raw) && !onlyDigits(raw).startsWith('92')) return raw;
  const d = normalizePkPhone(raw);
  if (!d.startsWith('03')) return d.slice(0, 11);
  const m = d.slice(0, 11);
  return m.length <= 4 ? m : `${m.slice(0, 4)}-${m.slice(4)}`;
}

export function cnicDigits(v: string | null | undefined): string {
  return onlyDigits(v).slice(0, 13);
}

/** 13 digits; the first is the province code 1–7. */
export function isCnic(v: string | null | undefined): boolean {
  return /^[1-7]\d{12}$/.test(onlyDigits(v));
}

/** "35301-1234567-1" while typing. */
export function formatCnic(v: string | null | undefined): string {
  const d = cnicDigits(v);
  if (d.length <= 5) return d;
  if (d.length <= 12) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
}

/** Form helpers: error text for a typed value (empty = no error unless required). */
export function mobileError(v: string | null | undefined, required = false): string | undefined {
  if (!onlyDigits(v)) return required ? 'Mobile number is required.' : undefined;
  return isPkMobile(v) ? undefined : MOBILE_ERROR;
}
export function phoneError(v: string | null | undefined, required = false): string | undefined {
  if (!onlyDigits(v)) return required ? 'Phone number is required.' : undefined;
  return isPkPhone(v) ? undefined : PHONE_ERROR;
}
export function cnicError(v: string | null | undefined, required = false): string | undefined {
  if (!onlyDigits(v)) return required ? 'CNIC is required.' : undefined;
  return isCnic(v) ? undefined : CNIC_ERROR;
}

/* ── zod fields (server) ─────────────────────────────────── */

const blankToUndefined = z
  .string()
  .trim()
  .max(40)
  .optional()
  .nullable()
  .transform((v) => (v ? v : undefined));

/** Optional Pakistani mobile → "03XXXXXXXXX" or undefined; anything else is refused. */
export const zMobile = blankToUndefined
  .transform((v) => (v && onlyDigits(v) ? normalizePkPhone(v) : undefined))
  .refine((v) => v === undefined || isPkMobile(v), MOBILE_ERROR);

/** Optional mobile or landline (hospital, branch, supplier, panel company). */
export const zPhone = blankToUndefined
  .transform((v) => (v && onlyDigits(v) ? normalizePkPhone(v) : undefined))
  .refine((v) => v === undefined || isPkPhone(v), PHONE_ERROR);

/** Optional CNIC → 13 digits or undefined. */
export const zCnic = blankToUndefined
  .transform((v) => (v && onlyDigits(v) ? onlyDigits(v) : undefined))
  .refine((v) => v === undefined || isCnic(v), CNIC_ERROR);

/** Like zPhone, but keeps "" so an edit form can clear the number. */
export const zPhoneOrBlank = z
  .string()
  .trim()
  .max(40)
  .optional()
  .transform((v) => (v === undefined ? undefined : onlyDigits(v) ? normalizePkPhone(v) : ''))
  .refine((v) => !v || isPkPhone(v), PHONE_ERROR);
