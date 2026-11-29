import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { defineModel } from './_model';
import { MODULES, ROLES } from '@/lib/access';

const permissionsSchema = new Schema(
  {
    canVoidSale: Boolean,
    canApplyDiscount: Boolean,
    canRefund: Boolean,
    canCancelToken: Boolean,
    canViewReports: Boolean,
    canManageStaff: Boolean,
    canViewCostPrice: Boolean,
    canStockAdjust: Boolean,
    canWriteOffDamage: Boolean,
    canDelete: Boolean,
    maxDiscountPercent: Number,
    /** Phase 10: largest single refund in Rs (0 = no limit). */
    maxRefundAmount: Number,
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    // super_admin has no business
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: String,
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true },
    avatar: String,
    /** Per-user screen list. Empty = role defaults (lib/access.ts). */
    moduleAccess: { type: [String], enum: MODULES, default: [] },
    /** Per-user overrides on top of role defaults. */
    permissions: { type: permissionsSchema, default: () => ({}) },
    isActive: { type: Boolean, default: true },
    lastLoginAt: Date,
    /** Set on password change; sessions issued before it stop working. */
    passwordChangedAt: Date,
  },
  { timestamps: true },
);

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: mongoose.Types.ObjectId };
export const User: Model<UserDoc> = defineModel<UserDoc>('User', userSchema);
