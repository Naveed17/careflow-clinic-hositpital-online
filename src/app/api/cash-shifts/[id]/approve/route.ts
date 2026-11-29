import { parseBody, withApi } from '@/lib/server/api';
import { approveSchema, approveShift } from '@/lib/server/shifts';

export const POST = withApi({ module: 'cash_shifts' }, async (req, ctx, params) => approveShift(ctx, params.id, await parseBody(req, approveSchema)));
