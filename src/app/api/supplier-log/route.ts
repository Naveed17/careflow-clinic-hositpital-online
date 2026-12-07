import { withApi } from '@/lib/server/api';
import { supplierLog } from '@/lib/server/supplierLog';
import { pkDate } from '@/lib/tz';

const isDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

/** Supplier Log: balances, overdue and every supplier entry (purchases, payments, returns, adjustments). */
export const GET = withApi({ module: 'supplier_log' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const to = isDate(u.get('to')) ? u.get('to')! : pkDate();
  const from = isDate(u.get('from')) ? u.get('from')! : `${to.slice(0, 8)}01`;
  return supplierLog(ctx, { from, to, supplierId: u.get('supplierId'), kind: u.get('kind') });
});
