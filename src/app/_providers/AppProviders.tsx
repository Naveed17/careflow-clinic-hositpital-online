'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { ColorModeContext, type ColorMode } from '@/theme/colorMode';
import { ThemeRegistry } from '@/theme/ThemeRegistry';
import { AppToastHost } from '@/components/AppToast';
import { COLOR_MODE_COOKIE } from '@/lib/prefs';
import type { AppBrand } from '@/theme/brand';

/** Same provider stack as CareFlow: color mode → theme → query client → date pickers. */
export function AppProviders({ children, initialMode, brand }: { children: ReactNode; initialMode: ColorMode; brand?: AppBrand }) {
  const [mode, setMode] = useState<ColorMode>(initialMode);

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false },
        },
      }),
  );

  const colorMode = useMemo(
    () => ({
      mode,
      toggleColorMode: () => {
        setMode((current) => {
          const next = current === 'light' ? 'dark' : 'light';
          document.cookie = `${COLOR_MODE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
          return next;
        });
      },
    }),
    [mode],
  );

  return (
    <ColorModeContext.Provider value={colorMode}>
      <ThemeRegistry brand={brand}>
        <QueryClientProvider client={queryClient}>
          <LocalizationProvider dateAdapter={AdapterDateFns}>
            {children}
            <AppToastHost />
          </LocalizationProvider>
        </QueryClientProvider>
      </ThemeRegistry>
    </ColorModeContext.Provider>
  );
}
