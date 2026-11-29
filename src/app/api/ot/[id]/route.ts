import { parseBody, withApi } from '@/lib/server/api';
import { setProcedureStatus, statusSchema } from '@/lib/server/procedures';

/** Completed (bills surgeon, team and implants) or Cancelled. */
export const POST = withApi({ module: 'ot' }, async (req, ctx, params) => setProcedureStatus(ctx, params.id, await parseBody(req, statusSchema)));
