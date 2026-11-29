import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { resolveSession } from '@/lib/server/session';
import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: 'Login' };

export default async function LoginPage() {
  const session = await resolveSession();
  if (session) redirect(session.user.role === 'super_admin' ? '/admin' : '/dashboard');
  return <LoginForm />;
}
