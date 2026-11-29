import { parseBody, withApi } from '@/lib/server/api';
import { createTokenSchema, loadToken, serializeTokens } from '@/lib/server/opd';

const vitalsSchema = createTokenSchema.shape.vitals.unwrap();

export const PATCH = withApi({ module: 'tokens' }, async (req, ctx, params) => {
  const vitals = await parseBody(req, vitalsSchema);
  const token = await loadToken(ctx, params.id);
  token.vitals = { ...(token.vitals ?? {}), ...vitals };
  await token.save();
  const [out] = await serializeTokens(ctx, [token]);
  return out;
});
