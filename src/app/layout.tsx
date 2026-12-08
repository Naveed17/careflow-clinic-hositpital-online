import type { Metadata, Viewport } from 'next';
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
import { ServiceWorkerRegistrar } from '@/components/Pwa';
import { resolveAppBrand } from '@/lib/server/session';

export const metadata: Metadata = {
  title: { default: 'CareFlow', template: '%s · CareFlow' },
  description: 'Hospital, clinic and medical store management',
  applicationName: 'CareFlow',
  appleWebApp: { capable: true, title: 'CareFlow', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#166534' },
    { media: '(prefers-color-scheme: dark)', color: '#052e16' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const initialMode = (await cookies()).get(COLOR_MODE_COOKIE)?.value === 'dark' ? 'dark' : 'light';
  // Business app colours (Settings → App colours); CareFlow default when none or signed out.
  const brand = await resolveAppBrand();

  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <AppRouterCacheProvider options={{ key: 'css' }}>
          <AppProviders initialMode={initialMode} brand={brand}>{children}</AppProviders>
          <ServiceWorkerRegistrar />
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
