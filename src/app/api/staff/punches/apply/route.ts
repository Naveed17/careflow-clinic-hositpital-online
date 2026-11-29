import { parseBody, withApi } from '@/lib/server/api';
import { applyPunches, punchApplySchema } from '@/lib/server/staff';

/** Punches → attendance for a date range (phase 11). */
export const POST = withApi({ module: 'staff' }, async (req, ctx) => applyPunches(ctx, await parseBody(req, punchApplySchema)));
