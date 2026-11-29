import { parseBody, withApi } from '@/lib/server/api';
import { requireAnyModule } from '@/lib/server/anyModule';
import { transfer, moveSchema } from '@/lib/server/ipd';

/** Move to another bed. */
export const POST = withApi({}, async (req, ctx, params) => {
  requireAnyModule(ctx, 'admissions', 'emergency');
  return transfer(ctx, params.id, await parseBody(req, moveSchema));
});
