import { parseBody, withApi } from '@/lib/server/api';
import { clearSchema, createClearance, listClearances } from '@/lib/server/dialysis';

/** Govt payment clearances (one cheque covering many register entries). */
export const GET = withApi({ module: 'ot' }, async (_req, ctx) => listClearances(ctx));

export const POST = withApi({ module: 'ot' }, async (req, ctx) => createClearance(ctx, await parseBody(req, clearSchema)));
