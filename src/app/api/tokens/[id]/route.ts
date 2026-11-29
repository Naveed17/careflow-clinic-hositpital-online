import { withApi } from '@/lib/server/api';
import { loadToken, serializeTokens } from '@/lib/server/opd';

export const GET = withApi({ module: 'tokens' }, async (_req, ctx, params) => {
  const token = await loadToken(ctx, params.id);
  const [out] = await serializeTokens(ctx, [token]);
  return out;
});
