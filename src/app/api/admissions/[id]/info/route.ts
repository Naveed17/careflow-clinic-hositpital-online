import { parseBody, withApi } from '@/lib/server/api';
import { requireAnyModule } from '@/lib/server/anyModule';
import { updateInfo, infoSchema } from '@/lib/server/ipd';

/** Doctor, diagnosis, complaint, triage. */
export const POST = withApi({}, async (req, ctx, params) => {
  requireAnyModule(ctx, 'admissions', 'emergency');
  return updateInfo(ctx, params.id, await parseBody(req, infoSchema));
});
