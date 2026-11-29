import { parseBody, withApi } from '@/lib/server/api';
import { cancelSchema, cancelToken, serializeTokens } from '@/lib/server/opd';

/** Cancel & refund the whole token. Needs canCancelToken (checked inside). */
export const POST = withApi({ module: 'tokens' }, async (req, ctx, params) => {
  const input = await parseBody(req, cancelSchema);
  const [out] = await serializeTokens(ctx, [await cancelToken(ctx, params.id, input)]);
  return out;
});
