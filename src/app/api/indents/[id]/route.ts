import { parseBody, withApi } from '@/lib/server/api';
import { actOnIndent, indentActionSchema } from '@/lib/server/nursing';

export const POST = withApi({}, async (req, ctx, params) => actOnIndent(ctx, params.id, await parseBody(req, indentActionSchema)));
