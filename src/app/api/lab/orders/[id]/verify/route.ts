import { withApi } from '@/lib/server/api';
import { assertOrderAccess } from '@/lib/server/diagAccess';
import { verifyOrder } from '@/lib/server/lab';

export const POST = withApi({}, async (_req, ctx, params) => {
  await assertOrderAccess(ctx, params.id);
  return verifyOrder(ctx, params.id);
});
