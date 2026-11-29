import { objectId, parseBody, withApi } from '@/lib/server/api';
import { doctorSchema, saveDoctor } from '@/lib/server/setup';

export const PATCH = withApi({}, async (req, ctx, params) =>
  saveDoctor(ctx, await parseBody(req, doctorSchema), String(objectId(params.id))),
);
