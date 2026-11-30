import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { connectDb } from '@/lib/server/db';
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions, BRANCH_COOKIE } from '@/lib/server/session';
import { ApiError, errorResponse, parseBody } from '@/lib/server/api';
import { User } from '@/models/User';
import { Business } from '@/models/Business';
import { AuditLog } from '@/models/AuditLog';

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

/** Simple per-email lockout: 5 wrong passwords → wait 15 minutes. Resets on server restart. */
const failures = new Map<string, { count: number; until: number }>();
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

export async function POST(req: Request): Promise<Response> {
  try {
    const { email, password } = await parseBody(req, bodySchema);

    const f = failures.get(email);
    if (f && f.count >= MAX_FAILS && f.until > Date.now()) {
      throw new ApiError(429, 'Too many wrong attempts. Try again in 15 minutes.');
    }

    await connectDb();
    const user = await User.findOne({ email }).select('+passwordHash');
    const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!user || !ok) {
      const next = { count: (f && f.until > Date.now() ? f.count : 0) + 1, until: Date.now() + LOCK_MS };
      failures.set(email, next);
      throw new ApiError(401, 'Wrong email or password.');
    }
    failures.delete(email);

    if (!user.isActive) throw new ApiError(403, 'This account is turned off. Ask the owner.');
    if (user.role !== 'super_admin') {
      const business = user.businessId ? await Business.findById(user.businessId).lean() : null;
      if (!business || !business.isActive) {
        throw new ApiError(403, 'This hospital account is suspended. Contact Carefellow support.');
      }
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = await createSessionToken(String(user._id), user.passwordChangedAt?.getTime() ?? 0);
    const store = await cookies();
    store.set(SESSION_COOKIE, token, await sessionCookieOptions());
    store.delete(BRANCH_COOKIE);

    await AuditLog.create({
      businessId: user.businessId ?? undefined,
      branchId: user.branchId ?? undefined,
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: 'auth.login',
      entity: 'User',
      entityId: String(user._id),
      entityLabel: user.email,
    }).catch(() => undefined);

    return Response.json({ ok: true, role: user.role });
  } catch (err) {
    return errorResponse(err);
  }
}
