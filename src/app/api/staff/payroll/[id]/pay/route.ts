import { parseBody, withApi } from '@/lib/server/api';
import { payPayroll, payPayrollSchema } from '@/lib/server/staff';

export const POST = withApi({ module: 'staff' }, async (req, ctx, params) => payPayroll(ctx, params.id, await parseBody(req, payPayrollSchema)));
