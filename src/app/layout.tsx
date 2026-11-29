import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v16-appRouter';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import './globals.css';
import { AppProviders } from './_providers/AppProviders';
import { COLOR_MODE_COOKIE } from '@/lib/prefs';

export const metadata: Metadata = {
  title: { default: 'Carefellow', template: '%s · Carefellow' },
  description: 'Hospital, clinic and medical store management',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const initialMode = (await cookies()).get(COLOR_MODE_COOKIE)?.value === 'dark' ? 'dark' : 'light';

  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <AppRouterCacheProvider options={{ key: 'css' }}>
          <AppProviders initialMode={initialMode}>{children}</AppProviders>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
