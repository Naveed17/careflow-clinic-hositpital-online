import { withApi } from '@/lib/server/api';
import { diagCategories } from '@/lib/server/diagAccess';
import { listOrders } from '@/lib/server/lab';

/**
 * GET /api/lab/orders?status=open|pending|processing|ready|all&from=&to=&q=&category=lab|radiology
 * Only categories the user's modules allow (Lab → lab, X-Ray → radiology).
 */
export const GET = withApi({}, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const allowed = diagCategories(ctx);
  const want = u.get('category');
  const categories = want === 'lab' || want === 'radiology' ? allowed.filter((c) => c === want) : allowed;
  return listOrders(ctx, { status: u.get('status'), from: u.get('from'), to: u.get('to'), search: u.get('q'), categories });
});
