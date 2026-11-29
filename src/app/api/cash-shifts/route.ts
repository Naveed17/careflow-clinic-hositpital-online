import { parseBody, withApi } from '@/lib/server/api';
import { openSchema, openShift, shiftOverview } from '@/lib/server/shifts';

export const GET = withApi({ module: 'cash_shifts' }, async (_req, ctx) => shiftOverview(ctx));

/** Open my shift with a float. */
export const POST = withApi({ module: 'cash_shifts' }, async (req, ctx) => openShift(ctx, await parseBody(req, openSchema)));
