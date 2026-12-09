import 'server-only';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { zMobile } from '@/lib/pk';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { User } from '@/models/User';
import { Branch } from '@/models/Branch';
import { Doctor } from '@/models/Doctor';
import {
  ACTION_PERMISSIONS,
  MODULES,
  MODULES_BY_TYPE,
  ROLES_BY_TYPE,
  effectiveModules,
  effectivePermissions,
  type BusinessType,
  type ModuleKey,
  type Role,
} from '@/lib/access';

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');

const permissionsSchema = z
  .object({
    ...Object.fromEntries(ACTION_PERMISSIONS.map((k) => [k, z.boolean()])),
    maxDiscountPercent: z.coerce.number().min(0).max(100),
    maxRefundAmount: z.coerce.number().int().min(0).max(100_000_000),
  })
  .partial();

const baseUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: zMobile,
  role: z.enum(['owner', 'manager', 'accountant', 'doctor', 'medical_officer', 'nurse', 'receptionist', 'lab_tech', 'radiology_tech', 'pharmacist', 'cashier', 'procedure_coordinator']),
  branchId: oid,
  /** Empty = role defaults. */
  moduleAccess: z.array(z.enum(MODULES)).default([]),
  /** null = role defaults. */
  permissions: permissionsSchema.nullable().default(null),
  /** Link a doctor login to its doctor record (own queue, later own earnings). */
  doctorId: oid.nullable().optional(),
});

export const createUserSchema = baseUserSchema.extend({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, 'must be at least 8 characters').max(200),
});

export const updateUserSchema = baseUserSchema.extend({
  isActive: z.boolean(),
  /** Optional new password set by the owner/manager. */
  newPassword: z
    .string()
    .max(200)
    .optional()
    .transform((v) => v || undefined)
    .refine((v) => !v || v.length >= 8, 'new password must be at least 8 characters'),
});

/** Who may manage which roles. Owner: everyone. Manager: staff below manager. */
function assertCanManage(ctx: ApiContext, targetRole: Role): void {
  ctx.require('canManageStaff');
  if (ctx.user.role === 'owner') return;
  if (targetRole === 'owner' || targetRole === 'manager') {
    throw new ApiError(403, 'Only the owner can add or change owners and managers.');
  }
}

function assertRoleAllowed(ctx: ApiContext, role: Role): void {
  const allowed = ROLES_BY_TYPE[ctx.business.type as BusinessType];
  if (!allowed.includes(role)) throw new ApiError(400, `A ${ctx.business.type.replace('_', ' ')} cannot have the role "${role}".`);
}

async function assertBranch(ctx: ApiContext, branchId: string): Promise<void> {
  if (!(await Branch.exists({ _id: branchId, businessId: ctx.businessId, isActive: true }))) {
    throw new ApiError(400, 'Branch not found.');
  }
}

/** Only modules this business type has; dashboard is always on. */
function cleanModules(ctx: ApiContext, modules: ModuleKey[]): ModuleKey[] {
  const typeModules = MODULES_BY_TYPE[ctx.business.type as BusinessType];
  const set = new Set(modules.filter((m) => typeModules.includes(m)));
  if (set.size > 0) set.add('dashboard');
  return typeModules.filter((m) => set.has(m));
}

async function linkDoctor(ctx: ApiContext, userId: mongoose.Types.ObjectId, role: Role, doctorId: string | null | undefined) {
  if (doctorId === undefined) return;
  // A user is linked to at most one doctor record.
  await Doctor.updateMany({ businessId: ctx.businessId, userId }, { $unset: { userId: 1 } });
  if (doctorId && (role === 'doctor' || role === 'radiology_tech' || role === 'lab_tech')) {
    // Doctor → doctor record; X-Ray / Lab technician → their staff share profile (for share / My share).
    const filter = { _id: doctorId, businessId: ctx.businessId, ...(role === 'doctor' ? {} : { shareOnly: true }) };
    const res = await Doctor.updateOne(filter, { $set: { userId } });
    if (res.matchedCount === 0) throw new ApiError(400, role === 'radiology_tech' ? 'X-Ray staff profile not found.' : role === 'lab_tech' ? 'Lab staff profile not found.' : 'Doctor record not found.');
  }
}

export async function listUsers(ctx: ApiContext) {
  ctx.require('canManageStaff');
  const [users, branches, doctors] = await Promise.all([
    User.find({ businessId: ctx.businessId }).sort({ isActive: -1, role: 1, name: 1 }).lean(),
    Branch.find({ businessId: ctx.businessId }).select('name').lean(),
    Doctor.find({ businessId: ctx.businessId, userId: { $exists: true } }).select('name userId').lean(),
  ]);
  const branchName = new Map(branches.map((b) => [String(b._id), b.name]));
  const doctorByUser = new Map(doctors.map((d) => [String(d.userId), { id: String(d._id), name: d.name }]));
  const type = ctx.business.type as BusinessType;
  return users.map((u) => {
    const subject = { role: u.role as Role, moduleAccess: (u.moduleAccess ?? []) as ModuleKey[], permissions: u.permissions ?? null };
    const hasCustomPermissions = Boolean(u.permissions && Object.values(u.permissions).some((v) => v !== null && v !== undefined));
    return {
      _id: String(u._id),
      name: u.name,
      email: u.email,
      phone: u.phone ?? null,
      role: u.role as Role,
      avatar: u.avatar ?? null,
      branchId: u.branchId ? String(u.branchId) : null,
      branchName: u.branchId ? (branchName.get(String(u.branchId)) ?? null) : null,
      isActive: u.isActive,
      lastLoginAt: u.lastLoginAt ?? null,
      moduleAccess: (u.moduleAccess ?? []) as ModuleKey[],
      customModules: (u.moduleAccess ?? []).length > 0,
      customPermissions: hasCustomPermissions,
      effectiveModules: effectiveModules(subject, { type, settings: ctx.business.settings as never }),
      effectivePermissions: effectivePermissions(subject),
      doctor: doctorByUser.get(String(u._id)) ?? null,
      isSelf: u._id.equals(ctx.user.id),
    };
  });
}

export async function createUser(ctx: ApiContext, input: z.infer<typeof createUserSchema>) {
  assertCanManage(ctx, input.role);
  assertRoleAllowed(ctx, input.role);
  await assertBranch(ctx, input.branchId);
  if (await User.exists({ email: input.email })) throw new ApiError(409, 'This email is already used by another account.');

  const user = await User.create({
    businessId: ctx.businessId,
    branchId: input.branchId,
    name: input.name,
    email: input.email,
    phone: input.phone,
    role: input.role,
    passwordHash: await bcrypt.hash(input.password, 10),
    moduleAccess: cleanModules(ctx, input.moduleAccess),
    permissions: input.permissions ?? {},
  });
  await linkDoctor(ctx, user._id, input.role, input.doctorId);
  await writeAudit(ctx, {
    action: 'user.create',
    entity: 'User',
    entityId: String(user._id),
    entityLabel: `${user.name} (${user.email})`,
    newValue: { role: user.role, branchId: input.branchId, moduleAccess: user.moduleAccess, permissions: input.permissions },
  });
  return { _id: String(user._id) };
}

export async function updateUser(ctx: ApiContext, id: string, input: z.infer<typeof updateUserSchema>) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid user.');
  const user = await User.findOne({ _id: id, businessId: ctx.businessId });
  if (!user) throw new ApiError(404, 'User not found.');

  // Must be allowed to manage both the current and the new role.
  assertCanManage(ctx, user.role as Role);
  assertCanManage(ctx, input.role);
  assertRoleAllowed(ctx, input.role);
  await assertBranch(ctx, input.branchId);

  const isSelf = user._id.equals(ctx.user.id);
  if (isSelf && (input.role !== user.role || !input.isActive)) {
    throw new ApiError(400, 'You cannot change your own role or turn off your own account.');
  }
  // Never leave the hospital without an active owner.
  if (user.role === 'owner' && (input.role !== 'owner' || !input.isActive)) {
    const owners = await User.countDocuments({ businessId: ctx.businessId, role: 'owner', isActive: true });
    if (owners <= 1) throw new ApiError(400, 'This is the only active owner. Add another owner first.');
  }

  const before = {
    role: user.role,
    branchId: user.branchId ? String(user.branchId) : null,
    isActive: user.isActive,
    moduleAccess: [...(user.moduleAccess ?? [])],
    permissions: user.permissions ? JSON.parse(JSON.stringify(user.permissions)) : null,
  };

  user.name = input.name;
  user.phone = input.phone;
  user.role = input.role;
  user.branchId = new mongoose.Types.ObjectId(input.branchId);
  user.isActive = input.isActive;
  user.moduleAccess = cleanModules(ctx, input.moduleAccess);
  user.set('permissions', input.permissions ?? {});
  if (input.newPassword) {
    user.passwordHash = await bcrypt.hash(input.newPassword, 10);
    user.passwordChangedAt = new Date(); // logs them out everywhere
  }
  await user.save();
  await linkDoctor(ctx, user._id, input.role, input.role === 'doctor' || input.role === 'radiology_tech' || input.role === 'lab_tech' ? input.doctorId : null);

  await writeAudit(ctx, {
    action: input.newPassword ? 'user.update_password_reset' : 'user.update',
    entity: 'User',
    entityId: String(user._id),
    entityLabel: `${user.name} (${user.email})`,
    oldValue: before,
    newValue: {
      role: user.role,
      branchId: input.branchId,
      isActive: user.isActive,
      moduleAccess: user.moduleAccess,
      permissions: input.permissions,
    },
  });
  return { ok: true };
}
