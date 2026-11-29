import { parseBody, withApi } from '@/lib/server/api';
import { closeSchema, closeShift } from '@/lib/server/shifts';

/** Close my open shift (Z report). */
export const POST = withApi({ module: 'cash_shifts' }, async (req, ctx) => closeShift(ctx, await parseBody(req, closeSchema)));
