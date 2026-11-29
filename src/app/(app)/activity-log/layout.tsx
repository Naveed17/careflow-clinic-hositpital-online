import { requireModule } from '@/lib/server/guard';

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireModule('activity_log');
  return children;
}
