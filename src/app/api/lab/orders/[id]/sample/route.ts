import { parseBody, withApi } from '@/lib/server/api';
import { sampleSchema, sampleStep } from '@/lib/server/lab';

export const POST = withApi({ module: 'lab' }, async (req, ctx, params) => sampleStep(ctx, params.id, await parseBody(req, sampleSchema)));
