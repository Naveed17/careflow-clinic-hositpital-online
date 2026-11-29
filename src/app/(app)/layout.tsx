import { redirect } from 'next/navigation';
import { resolveSession } from '@/lib/server/session';
import { SessionProvider } from '../_providers/SessionContext';
import { AppShell } from '@/layouts/AppShell';

/** Every tenant screen goes through here: no session → login. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await resolveSession();
  if (!session) redirect('/login');
  if (session.user.role === 'super_admin') redirect('/admin');

  return (
    <SessionProvider user={session.sessionUser}>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
