import 'server-only';
import mongoose from 'mongoose';
import type { ApiContext } from './api';
import { Doctor } from '@/models/Doctor';
import { User } from '@/models/User';

const escRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The X-Ray technician's share profile (a share-only doctor record linked to their login).
 * No manual linking needed: if the owner already added them under X-Ray staff (same name
 * or mobile), that profile is linked; otherwise a new one is made with no share yet
 * (the owner sets the rate on the X-Ray page).
 */
export async function ensureXrayProfile(ctx: ApiContext): Promise<mongoose.Types.ObjectId | null> {
  if (ctx.user.role !== 'radiology_tech') return null;
  const linked = await Doctor.findOne({ businessId: ctx.businessId, userId: ctx.user.id }).select('_id').lean();
  if (linked) return linked._id;

  const user = await User.findById(ctx.user.id).select('name phone').lean();
  const name = (user?.name ?? ctx.user.name).trim();
  const match = await Doctor.findOne({
    businessId: ctx.businessId,
    shareOnly: true,
    userId: { $exists: false },
    $or: [{ name: { $regex: `^${escRx(name)}$`, $options: 'i' } }, ...(user?.phone ? [{ phone: user.phone }] : [])],
  })
    .select('_id')
    .lean();
  if (match) {
    await Doctor.updateOne({ _id: match._id }, { $set: { userId: ctx.user.id } });
    return match._id;
  }
  const created = await Doctor.create({
    businessId: ctx.businessId,
    name,
    phone: user?.phone ?? undefined,
    shareOnly: true,
    userId: ctx.user.id,
    consultationFee: 0,
    commission: {},
    schedule: [],
  });
  return created._id;
}
