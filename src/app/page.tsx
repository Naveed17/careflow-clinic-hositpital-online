import { redirect } from 'next/navigation';
import { resolveSession } from '@/lib/server/session';

export default async function Home() {
  const session = await resolveSession();
  if (!session) redirect('/login');
  redirect(session.user.role === 'super_admin' ? '/admin' : '/dashboard');
}
