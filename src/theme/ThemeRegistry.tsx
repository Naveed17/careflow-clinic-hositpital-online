'use client';

import { useMemo, type JSX, type ReactNode } from 'react';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider as MuiThemeProvider } from '@mui/material/styles';
import { useColorMode } from './colorMode';
import { createTheme } from './create-theme';
import { GlobalStyles } from './globalStyles';
import { NO_BRAND, type AppBrand } from './brand';

export interface ThemeRegistryProps {
  children: ReactNode;
  /** Business app colours; NO_BRAND = CareFlow default. */
  brand?: AppBrand;
}

export function ThemeRegistry({ children, brand = NO_BRAND }: ThemeRegistryProps): JSX.Element {
  const { mode } = useColorMode();
  const { primary, secondary } = brand;
  const theme = useMemo(() => createTheme(mode, { primary, secondary }), [mode, primary, secondary]);

  return (
    <MuiThemeProvider theme={theme}>
      <CssBaseline />
      <GlobalStyles />
      {children}
    </MuiThemeProvider>
  );
}
