import { cookies } from 'next/headers';
import { BRANCH_COOKIE, SESSION_COOKIE } from '@/lib/server/session';

export async function POST(): Promise<Response> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(BRANCH_COOKIE);
  return Response.json({ ok: true });
}
