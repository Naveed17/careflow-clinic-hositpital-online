import { parseBody, withApi } from '@/lib/server/api';
import { saveSchedule, scheduleSchema } from '@/lib/server/dialysis';

export const POST = withApi({ module: 'ot' }, async (req, ctx) => saveSchedule(ctx, await parseBody(req, scheduleSchema)));
