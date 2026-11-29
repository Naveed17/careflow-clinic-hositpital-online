import { parseBody, withApi } from '@/lib/server/api';
import { completeSchema, completeSession } from '@/lib/server/dialysis';

export const POST = withApi({ module: 'ot' }, async (req, ctx, params) => completeSession(ctx, params.id, await parseBody(req, completeSchema)));
