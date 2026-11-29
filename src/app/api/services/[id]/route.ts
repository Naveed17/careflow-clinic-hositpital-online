import { objectId, parseBody, withApi } from '@/lib/server/api';
import { saveService, serviceSchema } from '@/lib/server/setup';

export const PATCH = withApi({}, async (req, ctx, params) =>
  saveService(ctx, await parseBody(req, serviceSchema), String(objectId(params.id))),
);
