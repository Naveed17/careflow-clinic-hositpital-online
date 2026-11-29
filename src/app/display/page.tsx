import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { resolveSession } from '@/lib/server/session';
import { DisplayScreen } from './DisplayScreen';

export const metadata: Metadata = { title: 'Waiting room' };

/** Waiting-room TV. The TV browser logs in once (e.g. as reception) and stays on this page. */
export default async function DisplayPage() {
  const session = await resolveSession();
  if (!session) redirect('/login');
  if (!session.modules.includes('tokens')) redirect('/dashboard');
  return <DisplayScreen logo={session.business?.logo ?? null} />;
}
