import { parseBody, withApi } from '@/lib/server/api';
import { payerSchema, savePayer } from '@/lib/server/payers';

export const PATCH = withApi({ module: 'panels' }, async (req, ctx, params) => savePayer(ctx, await parseBody(req, payerSchema), params.id));
