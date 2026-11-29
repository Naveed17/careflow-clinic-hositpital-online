import { parseBody, withApi } from '@/lib/server/api';
import { decideLeave, decideSchema } from '@/lib/server/staff';

export const POST = withApi({ module: 'staff' }, async (req, ctx, params) => decideLeave(ctx, params.id, await parseBody(req, decideSchema)));
