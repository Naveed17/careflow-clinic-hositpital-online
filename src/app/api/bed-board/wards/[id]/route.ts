import { parseBody, withApi } from '@/lib/server/api';
import { saveWard, wardSchema } from '@/lib/server/ipd';

export const PATCH = withApi({ module: 'bed_board' }, async (req, ctx, params) => saveWard(ctx, await parseBody(req, wardSchema), params.id));
