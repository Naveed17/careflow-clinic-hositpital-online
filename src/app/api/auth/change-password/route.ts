import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { ApiError, errorResponse, parseBody } from '@/lib/server/api';
import { createSessionToken, resolveSession, SESSION_COOKIE, sessionCookieOptions } from '@/lib/server/session';
import { User } from '@/models/User';
import { AuditLog } from '@/models/AuditLog';

const bodySchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'must be at least 8 characters').max(200),
});

/** Works for every logged-in user, including super admin. Other sessions are logged out. */
export async function POST(req: Request): Promise<Response> {
  try {
    const session = await resolveSession();
    if (!session) throw new ApiError(401, 'Please log in again.');
    const { currentPassword, newPassword } = await parseBody(req, bodySchema);

    const user = await User.findById(session.user.id).select('+passwordHash');
    if (!user) throw new ApiError(401, 'Please log in again.');
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new ApiError(400, 'Current password is wrong.');
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.passwordChangedAt = new Date();
    await user.save();

    // Keep this browser logged in with a fresh token.
    const token = await createSessionToken(String(user._id), user.passwordChangedAt.getTime());
    (await cookies()).set(SESSION_COOKIE, token, await sessionCookieOptions());

    await AuditLog.create({
      businessId: user.businessId ?? undefined,
      branchId: user.branchId ?? undefined,
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: 'auth.change_password',
      entity: 'User',
      entityId: String(user._id),
      entityLabel: user.email,
    }).catch(() => undefined);

    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
