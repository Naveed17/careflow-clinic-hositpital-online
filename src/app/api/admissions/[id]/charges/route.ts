import { parseBody, withApi } from '@/lib/server/api';
import { requireAnyModule } from '@/lib/server/anyModule';
import { addIpdCharge, chargeSchema } from '@/lib/server/ipd';

/** Doctor visit, test/service, medicines or other charge. */
export const POST = withApi({}, async (req, ctx, params) => {
  requireAnyModule(ctx, 'admissions', 'emergency');
  return addIpdCharge(ctx, params.id, await parseBody(req, chargeSchema));
});
