import { parseBody, withApi } from '@/lib/server/api';
import { saveStaff, staffSchema } from '@/lib/server/staff';

export const PATCH = withApi({ module: 'staff' }, async (req, ctx, params) => saveStaff(ctx, await parseBody(req, staffSchema), params.id));
