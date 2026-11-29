import { parseBody, withApi } from '@/lib/server/api';
import { changeStatus, serializeTokens, statusSchema } from '@/lib/server/opd';

export const PATCH = withApi({ module: 'tokens' }, async (req, ctx, params) => {
  const { status } = await parseBody(req, statusSchema);
  const [out] = await serializeTokens(ctx, [await changeStatus(ctx, params.id, status)]);
  return out;
});
