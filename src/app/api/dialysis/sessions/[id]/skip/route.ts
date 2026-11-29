import { parseBody, withApi } from '@/lib/server/api';
import { skipSchema, skipSession } from '@/lib/server/dialysis';

export const POST = withApi({ module: 'ot' }, async (req, ctx, params) => skipSession(ctx, params.id, await parseBody(req, skipSchema)));
