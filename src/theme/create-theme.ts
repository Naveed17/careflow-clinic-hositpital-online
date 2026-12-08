import { extendTheme } from '@mui/material/styles';
import type {} from '@mui/x-date-pickers/themeAugmentation';
import { colorSchemes } from './color-schemes';
import { components } from './components/components';
import { shadows } from './shadows';
import type { ColorScheme, Theme } from './types';
import { typography } from './typography';
import { brandPaletteColor, NO_BRAND, rangeFromHex, type AppBrand } from './brand';

/** CareFlow scheme, with the business's own colours swapped in when it picked any. */
function schemeFor(mode: ColorScheme, brand: AppBrand) {
  const base = colorSchemes[mode];
  if (!brand.primary && !brand.secondary) return base;
  const palette = { ...base.palette };
  if (brand.primary) {
    palette.primary = brandPaletteColor(brand.primary, mode);
    // Light mode's soft panel tint follows the brand (was a pale green).
    if (mode === 'light') palette.background = { ...palette.background, level1: rangeFromHex(brand.primary)[50] };
  }
  if (brand.secondary) palette.secondary = brandPaletteColor(brand.secondary, mode);
  return { ...base, palette };
}

export function createTheme(mode: ColorScheme, brand: AppBrand = NO_BRAND): Theme {
  const theme = extendTheme({
    breakpoints: { values: { xs: 0, sm: 600, md: 900, lg: 1200, xl: 1440 } },
    components,
    colorSchemes: {
      [mode]: schemeFor(mode, brand),
    },
    defaultColorScheme: mode,
    shadows,
    shape: { borderRadius: 16 },
    typography,
  });

  return theme;
}

export const createAppTheme = createTheme;
export const appTheme = createTheme('light');
