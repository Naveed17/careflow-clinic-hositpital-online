/**
 * Optional per-business app colours (Settings → App colours). When a business
 * has not picked any, the app keeps the CareFlow green/blue from colors.ts.
 */
import { shade, tint } from '@/lib/printBrand';
import type { PaletteRange } from './types';

export interface AppBrand {
  /** Buttons, active menu, links, table heads. null = CareFlow default. */
  primary: string | null;
  /** Secondary accents. null = CareFlow default. */
  secondary: string | null;
}

export const NO_BRAND: AppBrand = { primary: null, secondary: null };

const HEX = /^#[0-9a-fA-F]{6}$/;

export function validHex(v: unknown): string | null {
  return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : null;
}

export function appBrandFromSettings(settings: { appPrimaryColor?: string | null; appSecondaryColor?: string | null } | null | undefined): AppBrand {
  return { primary: validHex(settings?.appPrimaryColor), secondary: validHex(settings?.appSecondaryColor) };
}

/** Full 50–950 range with the chosen colour at 600 (same slot as CareFlow's main). */
export function rangeFromHex(hex: string): PaletteRange {
  return {
    50: tint(hex, 0.94),
    100: tint(hex, 0.86),
    200: tint(hex, 0.72),
    300: tint(hex, 0.54),
    400: tint(hex, 0.34),
    500: tint(hex, 0.15),
    600: hex,
    700: shade(hex, 0.16),
    800: shade(hex, 0.32),
    900: shade(hex, 0.46),
    950: shade(hex, 0.66),
  };
}

/** Relative luminance (WCAG). */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/** White or black text, whichever reads better on this colour. */
export function contrastText(hex: string): '#ffffff' | '#000000' {
  const l = luminance(hex);
  return (1.05 / (l + 0.05)) >= ((l + 0.05) / 0.05) ? '#ffffff' : '#000000';
}

/** Palette entry for MUI: light mode uses the picked colour; dark mode a lighter step so it shows on dark paper. */
export function brandPaletteColor(hex: string, mode: 'light' | 'dark') {
  const r = rangeFromHex(hex);
  const [light, main, dark] = mode === 'light' ? [r[400], r[600], r[700]] : [r[300], r[400], r[500]];
  return { ...r, light, main, dark, contrastText: contrastText(main) };
}
