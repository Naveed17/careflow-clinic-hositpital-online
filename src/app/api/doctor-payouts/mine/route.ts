import { withApi } from '@/lib/server/api';
import { myEarnings } from '@/lib/server/commission';

/** Doctor / X-Ray / Lab technician login → own commission lines (handover 6.11 "My Earnings"). */
export const GET = withApi({ roles: ['doctor', 'radiology_tech', 'lab_tech', 'owner', 'super_admin'] }, async (req, ctx) => {
  const sp = new URL(req.url).searchParams;
  return myEarnings(ctx, { from: sp.get('from'), to: sp.get('to') });
});
