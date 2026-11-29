import { parseBody, withApi } from '@/lib/server/api';
import { requireAnyModule } from '@/lib/server/anyModule';
import { convertToIpd, convertSchema } from '@/lib/server/ipd';

/** ER → IPD on the same bill. */
export const POST = withApi({}, async (req, ctx, params) => {
  requireAnyModule(ctx, 'admissions', 'emergency');
  return convertToIpd(ctx, params.id, await parseBody(req, convertSchema));
});
