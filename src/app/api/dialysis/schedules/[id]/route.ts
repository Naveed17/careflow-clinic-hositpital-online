import { parseBody, withApi } from '@/lib/server/api';
import { saveSchedule, scheduleSchema } from '@/lib/server/dialysis';

export const PATCH = withApi({ module: 'ot' }, async (req, ctx, params) => saveSchedule(ctx, await parseBody(req, scheduleSchema), params.id));
