import { parseBody, withApi } from '@/lib/server/api';
import { checkWardMeds, wardCheckSchema } from '@/lib/server/nursing';

export const POST = withApi({}, async (req, ctx, params) => checkWardMeds(ctx, params.id, await parseBody(req, wardCheckSchema)));
