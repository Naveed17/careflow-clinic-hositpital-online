import { parseBody, withApi } from '@/lib/server/api';
import { doctorSchema, saveDoctor } from '@/lib/server/setup';
import { Doctor } from '@/models/Doctor';

/**
 * Active doctors for this branch (or all with ?all=1 for the setup screens).
 * Share-only partners (X-Ray operator…) are left out of the normal list, so they never
 * appear in OPD, IPD or appointment doctor pickers.
 */
export const GET = withApi({}, async (req, ctx) => {
  const all = new URL(req.url).searchParams.get('all') === '1';
  const filter = all
    ? { businessId: ctx.businessId }
    : { businessId: ctx.businessId, isActive: true, shareOnly: { $ne: true }, $or: [{ branchIds: { $size: 0 } }, { branchIds: ctx.branchId }] };
  return Doctor.find(filter).sort({ name: 1 }).lean();
});

export const POST = withApi({}, async (req, ctx) => saveDoctor(ctx, await parseBody(req, doctorSchema)));
