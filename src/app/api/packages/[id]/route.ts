import { parseBody, withApi } from '@/lib/server/api';
import { packageSchema, savePackage } from '@/lib/server/payers';

export const PATCH = withApi({ module: 'panels' }, async (req, ctx, params) => savePackage(ctx, await parseBody(req, packageSchema), params.id));
