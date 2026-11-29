import { parseBody, withApi } from '@/lib/server/api';
import { editPayroll, payrollEditSchema } from '@/lib/server/staff';

export const PATCH = withApi({ module: 'staff' }, async (req, ctx, params) => editPayroll(ctx, params.id, await parseBody(req, payrollEditSchema)));
