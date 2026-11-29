import { withApi } from '@/lib/server/api';
import { listOrders } from '@/lib/server/lab';

/** GET /api/lab/orders?status=open|pending|processing|ready|all&from=&to=&q= */
export const GET = withApi({ module: 'lab' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  return listOrders(ctx, { status: u.get('status'), from: u.get('from'), to: u.get('to'), search: u.get('q') });
});
