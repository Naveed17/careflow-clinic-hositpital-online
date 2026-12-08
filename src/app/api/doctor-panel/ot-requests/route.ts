import { parseBody, withApi } from '@/lib/server/api';
import { requestProcedure, requestSchema } from '@/lib/server/procedures';

/** Doctor advises an operation from the consultation; OT schedules it. */
export const POST = withApi({ module: 'doctor_panel' }, async (req, ctx) => requestProcedure(ctx, await parseBody(req, requestSchema)));
