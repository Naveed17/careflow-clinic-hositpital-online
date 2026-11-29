import { withApi } from '@/lib/server/api';
import { onDutyNow } from '@/lib/server/staff';

/** Used by Emergency's "On duty now" (any logged-in user). */
export const GET = withApi({}, async (_req, ctx) => onDutyNow(ctx));
