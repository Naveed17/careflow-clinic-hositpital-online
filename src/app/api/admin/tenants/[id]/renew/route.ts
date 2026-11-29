import { parseBody } from '@/lib/server/api';
import { renew, renewSchema, withAdmin } from '@/lib/server/admin';

export const POST = withAdmin(async (req, admin, params) => renew(admin, params.id, await parseBody(req, renewSchema)));
