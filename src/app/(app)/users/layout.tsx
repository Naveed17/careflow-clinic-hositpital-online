import { requirePermission } from '@/lib/server/guard';

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requirePermission('canManageStaff');
  return children;
}
