import { parseBody, withApi } from '@/lib/server/api';
import { requireAnyModule } from '@/lib/server/anyModule';
import { discharge, dischargeSchema } from '@/lib/server/ipd';

/** Discharge (checks, owner override, khata, bed release). */
export const POST = withApi({}, async (req, ctx, params) => {
  requireAnyModule(ctx, 'admissions', 'emergency');
  return discharge(ctx, params.id, await parseBody(req, dischargeSchema));
});
