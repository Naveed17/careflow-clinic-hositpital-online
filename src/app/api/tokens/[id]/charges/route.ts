import { parseBody, withApi } from '@/lib/server/api';
import { addCharge, addChargeSchema, serializeTokens } from '@/lib/server/opd';

/** Add a test/service or a pharmacy amount to the token bill. */
export const POST = withApi({ module: 'tokens' }, async (req, ctx, params) => {
  const input = await parseBody(req, addChargeSchema);
  const [out] = await serializeTokens(ctx, [await addCharge(ctx, params.id, input)]);
  return out;
});
