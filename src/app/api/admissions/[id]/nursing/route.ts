import { parseBody, withApi } from '@/lib/server/api';
import { addRecord, nursingFor, recordSchema } from '@/lib/server/nursing';

export const GET = withApi({}, async (_req, ctx, params) => nursingFor(ctx, params.id));
export const POST = withApi({}, async (req, ctx, params) => addRecord(ctx, params.id, await parseBody(req, recordSchema)));
