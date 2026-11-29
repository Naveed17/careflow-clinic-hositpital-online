import { objectId, parseBody, withApi } from '@/lib/server/api';
import { departmentSchema, saveDepartment } from '@/lib/server/setup';

export const PATCH = withApi({}, async (req, ctx, params) =>
  saveDepartment(ctx, await parseBody(req, departmentSchema), String(objectId(params.id))),
);
