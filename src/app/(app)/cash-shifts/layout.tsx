import { requireModule } from '@/lib/server/guard';

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireModule('cash_shifts');
  return children;
}
