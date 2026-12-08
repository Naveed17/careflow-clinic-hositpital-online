import { parseBody, withApi } from '@/lib/server/api';
import { assertOrderAccess } from '@/lib/server/diagAccess';
import { sampleSchema, sampleStep } from '@/lib/server/lab';

export const POST = withApi({}, async (req, ctx, params) => {
  await assertOrderAccess(ctx, params.id);
  return sampleStep(ctx, params.id, await parseBody(req, sampleSchema));
});
