import { objectId, parseBody, withApi } from '@/lib/server/api';
import { saveUnit, unitSchema } from '@/lib/server/dialysis';

export const PATCH = withApi({ module: 'ot' }, async (req, ctx, params) => saveUnit(ctx, await parseBody(req, unitSchema), String(objectId(params.id, 'unit'))));
