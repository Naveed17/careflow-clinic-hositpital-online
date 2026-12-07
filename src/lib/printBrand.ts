/**
 * Hospital branding for printed documents: the uploaded logo and the two print
 * colours chosen in Settings. A4 prints use the colours; thermal slips stay black.
 */
import type { BusinessSettingsView } from '@/lib/client-types';

export const DEFAULT_PRIMARY = '#1d7480';
export const DEFAULT_SECONDARY = '#12364a';

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Mix a colour with white (amount 0–1 of white). */
export function tint(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) + (255 - ((n >> shift) & 255)) * amount);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`;
}

/** Mix a colour with black (amount 0–1 of black). */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount));
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`;
}

export interface PrintBrand {
  logo: string | null;
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primarySoft: string;
  secondary: string;
}

export function printBrand(business: Pick<BusinessSettingsView, 'logo' | 'settings'>): PrintBrand {
  const p = business.settings?.printPrimaryColor;
  const s = business.settings?.printSecondaryColor;
  const primary = p && HEX.test(p) ? p : DEFAULT_PRIMARY;
  const secondary = s && HEX.test(s) ? s : DEFAULT_SECONDARY;
  return { logo: business.logo || null, primary, primaryDark: shade(primary, 0.25), primaryLight: tint(primary, 0.9), primarySoft: tint(primary, 0.8), secondary };
}
