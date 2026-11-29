import { parseBody } from '@/lib/server/api';
import { createTenant, createTenantSchema, listTenants, withAdmin } from '@/lib/server/admin';

export const GET = withAdmin(async () => listTenants());
export const POST = withAdmin(async (req, admin) => createTenant(admin, await parseBody(req, createTenantSchema)));
