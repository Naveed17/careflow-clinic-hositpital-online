import 'server-only';
import { redirect } from 'next/navigation';
import { resolveSession } from './session';
import type { ModuleKey } from '@/lib/access';

/** Page-level check (the API checks again on every call). */
export async function requireModule(module: ModuleKey): Promise<void> {
  const session = await resolveSession();
  if (!session) redirect('/login');
  if (!session.modules.includes(module)) redirect('/dashboard');
}

/** Page-level permission check, e.g. Users & Access needs canManageStaff. */
export async function requirePermission(permission: import('@/lib/access').ActionPermission): Promise<void> {
  const session = await resolveSession();
  if (!session) redirect('/login');
  if (!session.sessionUser.permissions[permission]) redirect('/dashboard');
}
