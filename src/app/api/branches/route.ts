import { ApiError, parseBody, withApi } from '@/lib/server/api';
import { writeAudit } from '@/lib/server/audit';
import { branchSchema } from '@/lib/server/branches';
import { Branch } from '@/models/Branch';

/** Branches of this business (user setup and the branch switcher). ?all=1 also lists closed ones. */
export const GET = withApi({}, async (req, ctx) => {
  const all = new URL(req.url).searchParams.get('all') === '1';
  return Branch.find({ businessId: ctx.businessId, ...(all ? {} : { isActive: true }) })
    .sort({ isMain: -1, name: 1 })
    .select('name address phone isMain isActive')
    .lean();
});

export const POST = withApi({ roles: ['owner'] }, async (req, ctx) => {
  const input = await parseBody(req, branchSchema);
  if (await Branch.exists({ businessId: ctx.businessId, name: input.name })) throw new ApiError(409, 'A branch with this name already exists.');
  const b = await Branch.create({ businessId: ctx.businessId, ...input, isMain: false });
  await writeAudit(ctx, { action: 'branch.create', entity: 'Branch', entityId: String(b._id), entityLabel: b.name });
  return b;
});
