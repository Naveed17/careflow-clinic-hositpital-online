import { parseBody, withApi } from '@/lib/server/api';
import { rescheduleProcedure, rescheduleSchema } from '@/lib/server/procedures';

/** Move a booked case to another time / room (with a reason). */
export const POST = withApi({ module: 'ot' }, async (req, ctx, params) => rescheduleProcedure(ctx, params.id, await parseBody(req, rescheduleSchema)));
