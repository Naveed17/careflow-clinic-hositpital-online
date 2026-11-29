import { parseBody, withApi } from '@/lib/server/api';
import { departmentSchema, saveDepartment } from '@/lib/server/setup';
import { Department } from '@/models/Department';

export const GET = withApi({}, async (req, ctx) => {
  const all = new URL(req.url).searchParams.get('all') === '1';
  return Department.find({ businessId: ctx.businessId, ...(all ? {} : { isActive: true }) }).sort({ name: 1 }).lean();
});

export const POST = withApi({}, async (req, ctx) => saveDepartment(ctx, await parseBody(req, departmentSchema)));
