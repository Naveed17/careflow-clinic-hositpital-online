import { parseBody, withApi } from '@/lib/server/api';
import { createIndent, indentSchema } from '@/lib/server/nursing';

export const POST = withApi({}, async (req, ctx, params) => createIndent(ctx, params.id, await parseBody(req, indentSchema)));
