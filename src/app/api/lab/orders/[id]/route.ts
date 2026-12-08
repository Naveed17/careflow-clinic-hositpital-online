import { parseBody, withApi } from '@/lib/server/api';
import { assertOrderAccess } from '@/lib/server/diagAccess';
import { getOrder, resultSchema, saveResult } from '@/lib/server/lab';

// Lab module opens lab tests, X-Ray module opens radiology (see diagAccess).
export const GET = withApi({}, async (_req, ctx, params) => {
  await assertOrderAccess(ctx, params.id);
  return getOrder(ctx, params.id);
});

/** Save results; status "processing" (draft) or "ready" (final). */
export const PATCH = withApi({}, async (req, ctx, params) => {
  await assertOrderAccess(ctx, params.id);
  return saveResult(ctx, params.id, await parseBody(req, resultSchema));
});
