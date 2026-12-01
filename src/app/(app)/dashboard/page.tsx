import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { resolveSession } from '@/lib/server/session';
import { CashTransaction } from '@/models/CashTransaction';
import { Appointment } from '@/models/Appointment';
import { pkDate, pkDayRange } from '@/lib/tz';
import { DashboardView, type DashboardTotals } from './DashboardView';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const session = await resolveSession();
  if (!session || !session.business || !session.branch) redirect('/login');

  const businessId = session.business._id;
  const branchId = session.branch._id;
  const today = pkDate();
  const { start, end } = pkDayRange(today);
  const canSeeMoney = session.sessionUser.permissions.canViewReports || session.modules.includes('cash_shifts');

  // Calendar dots: appointments from last month to next month.
  const [y, m] = today.split('-').map(Number);
  const calFrom = pkDate(new Date(Date.UTC(y, m - 2, 1, 12)));
  const calTo = pkDate(new Date(Date.UTC(y, m + 1, 0, 12)));

  const [rows, appts] = await Promise.all([
    canSeeMoney
      ? // Read from the ledger, not from tokens/sales (handover 11.6).
        CashTransaction.aggregate<{ _id: { direction: string; method: string }; amount: number; count: number }>([
          { $match: { businessId, branchId, at: { $gte: start, $lte: end } } },
          { $group: { _id: { direction: '$direction', method: '$method' }, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
        ])
      : Promise.resolve([]),
    session.modules.includes('appointments')
      ? Appointment.find({ businessId, branchId, date: { $gte: calFrom, $lte: calTo } }).select('date status').lean()
      : Promise.resolve([]),
  ]);

  let totals: DashboardTotals | null = null;
  if (canSeeMoney) {
    const sum = (direction: string, pred: (method: string) => boolean) =>
      rows.filter((r) => r._id.direction === direction && pred(r._id.method)).reduce((s, r) => s + r.amount, 0);
    totals = {
      cashIn: sum('in', (m) => m === 'cash'),
      digitalIn: sum('in', (m) => m === 'easypaisa' || m === 'jazzcash' || m === 'bank'),
      creditGiven: sum('in', (m) => m === 'credit'),
      out: sum('out', (m) => m !== 'credit'),
      entries: rows.reduce((s, r) => s + r.count, 0),
    };
  }

  return (
    <DashboardView
      today={today}
      totals={totals}
      apptDays={appts.map((a) => ({ date: a.date, status: a.status }))}
    />
  );
}
