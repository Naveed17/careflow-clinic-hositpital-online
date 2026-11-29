import { withApi } from '@/lib/server/api';
import { listClaims } from '@/lib/server/payers';

/** ?status=open|pending|submitted|approved|partly_approved|rejected|paid&payerId=&q= */
export const GET = withApi({ module: 'panels' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  return listClaims(ctx, { status: u.get('status'), payerId: u.get('payerId'), search: u.get('q') });
});
