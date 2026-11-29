import { parseBody, withApi } from '@/lib/server/api';
import { requireAnyModule } from '@/lib/server/anyModule';
import { setDiscount, discountSchema } from '@/lib/server/ipd';

/** Rs off the whole bill, with a reason. */
export const POST = withApi({}, async (req, ctx, params) => {
  requireAnyModule(ctx, 'admissions', 'emergency');
  return setDiscount(ctx, params.id, await parseBody(req, discountSchema));
});
