import { cookies } from 'next/headers';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ApiError, parseBody, withApi } from '@/lib/server/api';
import { writeAudit } from '@/lib/server/audit';
import { BRANCH_COOKIE, sessionCookieOptions } from '@/lib/server/session';
import { TRUSTED_ROLES } from '@/lib/access';
import { Branch } from '@/models/Branch';

/** Owner / manager work in another branch of the same business (handover 2: staff stay tied to one branch). */
export const POST = withApi({}, async (req, ctx) => {
  const { branchId } = await parseBody(req, z.object({ branchId: z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id') }));
  if (!TRUSTED_ROLES.includes(ctx.user.role)) throw new ApiError(403, 'Only the owner or manager can switch branch.');
  const b = await Branch.findOne({ _id: branchId, businessId: ctx.businessId, isActive: true }).lean();
  if (!b) throw new ApiError(404, 'Branch not found.');
  const store = await cookies();
  store.set(BRANCH_COOKIE, String(b._id), await sessionCookieOptions());
  await writeAudit(ctx, { action: 'branch.switch', entity: 'Branch', entityId: String(b._id), entityLabel: b.name });
  return { ok: true, name: b.name };
});
