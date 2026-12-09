import { parseBody, withApi } from '@/lib/server/api';
import { assignDepartmentShare, assignShareSchema } from '@/lib/server/setup';

/** Lab / X-Ray staff share on every test of the department in one go. */
export const POST = withApi({}, async (req, ctx) => assignDepartmentShare(ctx, await parseBody(req, assignShareSchema)));
