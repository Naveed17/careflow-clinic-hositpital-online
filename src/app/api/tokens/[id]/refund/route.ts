import { parseBody, withApi } from '@/lib/server/api';
import { refundLine, refundSchema, serializeTokens } from '@/lib/server/opd';

/** Refund one charge line. Needs canRefund (checked inside). */
export const POST = withApi({ module: 'tokens' }, async (req, ctx, params) => {
  const input = await parseBody(req, refundSchema);
  const [out] = await serializeTokens(ctx, [await refundLine(ctx, params.id, input)]);
  return out;
});
