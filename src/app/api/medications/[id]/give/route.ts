import { parseBody, withApi } from '@/lib/server/api';
import { giveDose, giveSchema } from '@/lib/server/nursing';

export const POST = withApi({}, async (req, ctx, params) => giveDose(ctx, params.id, await parseBody(req, giveSchema)));
