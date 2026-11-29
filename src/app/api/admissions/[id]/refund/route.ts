import { parseBody, withApi } from '@/lib/server/api';
import { requireAnyModule } from '@/lib/server/anyModule';
import { refundIpdLine, lineRefundSchema } from '@/lib/server/ipd';

/** Refund on one charge line, with a reason. */
export const POST = withApi({}, async (req, ctx, params) => {
  requireAnyModule(ctx, 'admissions', 'emergency');
  return refundIpdLine(ctx, params.id, await parseBody(req, lineRefundSchema));
});
