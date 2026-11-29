import 'server-only';
import type { ClientSession, Types } from 'mongoose';
import { Counter } from '@/models/Counter';

/**
 * Next number for a counter, atomically (one findOneAndUpdate).
 * `start` is used only when the counter doesn't exist yet, so a hospital's MR
 * numbers can continue from its paper register (handover 6.1).
 *
 * Fixes CareFlow's `MAX()+1` (two counters clashing, reused numbers after delete).
 */
export async function nextSequence(
  businessId: Types.ObjectId | string,
  key: string,
  opts: { start?: number; session?: ClientSession } = {},
): Promise<number> {
  const start = Math.max(1, Math.floor(opts.start ?? 1));
  const doc = await Counter.findOneAndUpdate(
    { businessId, key },
    [{ $set: { value: { $add: [{ $ifNull: ['$value', start - 1] }, 1] } } }],
    { upsert: true, new: true, session: opts.session, updatePipeline: true },
  ).lean();
  if (!doc) throw new Error(`Counter ${key} failed`);
  return doc.value;
}

/** `ADM-0001` style. */
export function formatNumber(prefix: string, n: number, width = 4): string {
  return `${prefix}-${String(n).padStart(width, '0')}`;
}

/** Counter keys in one place, so migration can carry them (handover 15.3). */
export const SEQ = {
  mr: 'mr',
  treatment: 'treatment',
  admission: 'admission',
  er: 'er',
  sale: 'sale',
  gatePass: 'gate_pass',
  payout: 'doctor_payout',
  /** Daily token number. scopeId = branch, department or doctor id. */
  token: (day: string, scope: 'hospital' | 'department' | 'doctor', scopeId: string) =>
    `token:${day}:${scope}:${scopeId}`,
  saleReturn: (year: number) => `sale_return:${year}`,
} as const;
