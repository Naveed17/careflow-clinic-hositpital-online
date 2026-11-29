import { parseBody } from '@/lib/server/api';
import { tenantDetail, updateTenant, updateTenantSchema, withAdmin } from '@/lib/server/admin';

export const GET = withAdmin(async (_req, _admin, params) => tenantDetail(params.id));
export const PATCH = withAdmin(async (req, admin, params) => updateTenant(admin, params.id, await parseBody(req, updateTenantSchema)));
