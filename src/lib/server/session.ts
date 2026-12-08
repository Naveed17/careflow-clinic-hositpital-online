import 'server-only';
import { SignJWT, jwtVerify } from 'jose';
import { cookies, headers } from 'next/headers';
import mongoose from 'mongoose';
import { cache } from 'react';
import { connectDb } from './db';
import { User } from '@/models/User';
import { Business, type BusinessDoc } from '@/models/Business';
import { Branch } from '@/models/Branch';
import {
  effectiveModules,
  effectivePermissions,
  TRUSTED_ROLES,
  type BusinessType,
  type ModuleKey,
  type Role,
} from '@/lib/access';
import type { SessionUser } from '@/lib/session-types';
import { appBrandFromSettings, NO_BRAND, type AppBrand } from '@/theme/brand';

export const SESSION_COOKIE = 'cf_session';
/** Owner/manager can switch branch; the choice lives in this cookie and is re-checked on every request. */
export const BRANCH_COOKIE = 'cf_branch';
const SESSION_HOURS = 12;

function secret(): Uint8Array {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32) {
    throw new Error('AUTH_SECRET must be set to at least 32 characters (see .env.example).');
  }
  return new TextEncoder().encode(value);
}

interface TokenPayload {
  sub: string;
  /** Bumped by password change so old sessions stop working. */
  ver: number;
}

export async function createSessionToken(userId: string, ver: number): Promise<string> {
  return new SignJWT({ ver })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secret());
}

export async function verifySessionToken(token: string | undefined): Promise<TokenPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
    if (typeof payload.sub !== 'string') return null;
    return { sub: payload.sub, ver: Number(payload.ver ?? 0) };
  } catch {
    return null;
  }
}

/**
 * Cookie settings for the login and branch cookies. `secure` follows the real
 * connection: a browser drops a Secure cookie on plain http (e.g. a VPS reached
 * by IP before HTTPS is set up), so login would silently fail there.
 * COOKIE_SECURE=true|false overrides; behind a proxy, send X-Forwarded-Proto.
 */
export async function sessionCookieOptions() {
  const forced = process.env.COOKIE_SECURE?.trim().toLowerCase();
  let secure: boolean;
  if (forced === 'true' || forced === 'false') {
    secure = forced === 'true';
  } else {
    const h = await headers();
    const proto = h.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
    secure = proto ? proto === 'https' : process.env.NODE_ENV === 'production';
  }
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge: SESSION_HOURS * 60 * 60,
  };
}

/** Everything a request needs about who is calling. Loaded fresh from the DB each time. */
export interface ResolvedSession {
  user: {
    id: mongoose.Types.ObjectId;
    name: string;
    email: string;
    role: Role;
    avatar: string | null;
  };
  business: BusinessDoc | null;
  branch: { _id: mongoose.Types.ObjectId; name: string } | null;
  modules: ModuleKey[];
  sessionUser: SessionUser;
}

async function loadSession(): Promise<ResolvedSession | null> {
  const store = await cookies();
  const payload = await verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!payload || !mongoose.isValidObjectId(payload.sub)) return null;

  await connectDb();
  const user = await User.findById(payload.sub).lean();
  if (!user || !user.isActive) return null;
  // Password changed after this token was issued → session is dead.
  if (payload.ver !== (user.passwordChangedAt?.getTime() ?? 0)) return null;

  const role = user.role as Role;
  let business: BusinessDoc | null = null;
  let branch: { _id: mongoose.Types.ObjectId; name: string } | null = null;

  if (role !== 'super_admin') {
    if (!user.businessId) return null;
    business = await Business.findById(user.businessId).lean<BusinessDoc>();
    if (!business || !business.isActive) return null;

    // Staff are tied to their branch; owner/manager may pick another branch of the same business.
    const wanted = store.get(BRANCH_COOKIE)?.value;
    let branchDoc = null;
    if (wanted && TRUSTED_ROLES.includes(role) && mongoose.isValidObjectId(wanted)) {
      branchDoc = await Branch.findOne({ _id: wanted, businessId: business._id, isActive: true }).lean();
    }
    if (!branchDoc && user.branchId) {
      branchDoc = await Branch.findOne({ _id: user.branchId, businessId: business._id }).lean();
    }
    if (!branchDoc) {
      branchDoc = await Branch.findOne({ businessId: business._id, isMain: true }).lean();
    }
    if (!branchDoc) return null;
    branch = { _id: branchDoc._id, name: branchDoc.name };
  }

  const subject = {
    role,
    moduleAccess: (user.moduleAccess ?? []) as ModuleKey[],
    permissions: user.permissions ?? null,
  };
  const modules: ModuleKey[] = business
    ? effectiveModules(subject, {
        type: business.type as BusinessType,
        settings: business.settings as Parameters<typeof effectiveModules>[1]['settings'],
      })
    : [];

  const sessionUser: SessionUser = {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role,
    avatar: user.avatar ?? null,
    business: business
      ? { id: String(business._id), name: business.name, type: business.type as BusinessType, logo: business.logo ?? null }
      : null,
    branch: branch ? { id: String(branch._id), name: branch.name } : null,
    modules,
    permissions: effectivePermissions(subject),
  };

  return {
    user: { id: user._id, name: user.name, email: user.email, role, avatar: user.avatar ?? null },
    business,
    branch,
    modules,
    sessionUser,
  };
}

/** Per-request memo: the root layout (theme colours) and the app layout share one lookup. */
export const resolveSession = cache(loadSession);

/** App colours of the signed-in user's business, for the theme. Never throws: login must still render. */
export async function resolveAppBrand(): Promise<AppBrand> {
  try {
    const session = await resolveSession();
    return session?.business ? appBrandFromSettings(session.business.settings as Parameters<typeof appBrandFromSettings>[0]) : NO_BRAND;
  } catch {
    return NO_BRAND;
  }
}
