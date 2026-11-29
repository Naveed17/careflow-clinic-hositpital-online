import { parseBody } from '@/lib/server/api';
import { impersonate, impersonateSchema, withAdmin } from '@/lib/server/admin';

export const POST = withAdmin(async (req, admin, params) => impersonate(admin, params.id, await parseBody(req, impersonateSchema)));
