import { parseBody, withApi } from '@/lib/server/api';
import { createPurchase, listPurchases, purchaseSchema } from '@/lib/server/pharmacy';
import { pkDate } from '@/lib/tz';

const isDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

export const GET = withApi({ module: 'pharmacy' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const to = isDate(u.get('to')) ? u.get('to')! : pkDate();
  const from = isDate(u.get('from')) ? u.get('from')! : to.slice(0, 8) + '01';
  return listPurchases(ctx, from, to);
});

export const POST = withApi({ module: 'pharmacy' }, async (req, ctx) => createPurchase(ctx, await parseBody(req, purchaseSchema)));
