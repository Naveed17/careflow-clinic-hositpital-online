import { parseBody, withApi } from '@/lib/server/api';
import { createSale, listSales, saleSchema } from '@/lib/server/pharmacy';
import { pkDate } from '@/lib/tz';

const isDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

export const GET = withApi({ module: 'pharmacy' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const from = isDate(u.get('from')) ? u.get('from')! : pkDate();
  const to = isDate(u.get('to')) ? u.get('to')! : from;
  return listSales(ctx, { from, to, search: u.get('q') });
});

/** POS sale (also ward pharmacy when admissionId is given). */
export const POST = withApi({ module: 'pharmacy' }, async (req, ctx) => createSale(ctx, await parseBody(req, saleSchema)));
