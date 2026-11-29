import { ApiError, parseBody, withApi } from '@/lib/server/api';
import { writeAudit } from '@/lib/server/audit';
import { Branch } from '@/models/Branch';
import { branchSchema } from '@/lib/server/branches';

export const PATCH = withApi({ roles: ['owner'] }, async (req, ctx, params) => {
  const input = await parseBody(req, branchSchema);
  const before = await Branch.findOne({ _id: params.id, businessId: ctx.businessId }).lean();
  if (!before) throw new ApiError(404, 'Branch not found.');
  if (before.isMain && !input.isActive) throw new ApiError(400, 'The main branch cannot be closed.');
  const b = await Branch.findOneAndUpdate({ _id: params.id, businessId: ctx.businessId }, input, { new: true }).lean();
  await writeAudit(ctx, { action: 'branch.update', entity: 'Branch', entityId: params.id, entityLabel: b?.name, oldValue: { name: before.name, isActive: before.isActive }, newValue: { name: b?.name, isActive: b?.isActive } });
  return b;
});
