import { parseBody, withApi } from '@/lib/server/api';
import { requireAnyModule } from '@/lib/server/anyModule';
import { ipdPayment, paymentSchema } from '@/lib/server/ipd';

/** Deposit, or money returned to the patient. */
export const POST = withApi({}, async (req, ctx, params) => {
  requireAnyModule(ctx, 'admissions', 'emergency');
  return ipdPayment(ctx, params.id, await parseBody(req, paymentSchema));
});
