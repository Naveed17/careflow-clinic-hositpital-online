import { parseBody, withApi } from '@/lib/server/api';
import { addExtraSession, extraSchema } from '@/lib/server/dialysis';

export const POST = withApi({ module: 'ot' }, async (req, ctx) => addExtraSession(ctx, await parseBody(req, extraSchema)));
