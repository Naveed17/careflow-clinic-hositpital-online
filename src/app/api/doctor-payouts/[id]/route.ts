import { withApi } from '@/lib/server/api';
import { earningLines } from '@/lib/server/commission';

export const GET = withApi({ module: 'doctor_payouts' }, async (req, ctx, params) => {
  const sp = new URL(req.url).searchParams;
  return earningLines(ctx, params.id, { status: sp.get('status'), from: sp.get('from'), to: sp.get('to') });
});
