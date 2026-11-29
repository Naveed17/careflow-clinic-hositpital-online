import { parseBody, withApi } from '@/lib/server/api';
import { getOrder, resultSchema, saveResult } from '@/lib/server/lab';

export const GET = withApi({ module: 'lab' }, async (_req, ctx, params) => getOrder(ctx, params.id));

/** Save results; status "processing" (draft) or "ready" (final). */
export const PATCH = withApi({ module: 'lab' }, async (req, ctx, params) => saveResult(ctx, params.id, await parseBody(req, resultSchema)));
