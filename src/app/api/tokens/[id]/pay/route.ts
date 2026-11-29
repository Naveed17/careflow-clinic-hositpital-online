import { parseBody, withApi } from '@/lib/server/api';
import { collectDue, paySchema, serializeTokens } from '@/lib/server/opd';

export const POST = withApi({ module: 'tokens' }, async (req, ctx, params) => {
  const input = await parseBody(req, paySchema);
  const [out] = await serializeTokens(ctx, [await collectDue(ctx, params.id, input)]);
  return out;
});
