import { parseBody, withApi } from '@/lib/server/api';
import { importPunches, punchImportSchema } from '@/lib/server/staff';

/** Device export (text / CSV) → punches (phase 11). */
export const POST = withApi({ module: 'staff' }, async (req, ctx) => importPunches(ctx, await parseBody(req, punchImportSchema)));
