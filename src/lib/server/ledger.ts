import 'server-only';
import type { ClientSession, Types } from 'mongoose';
import { CashTransaction, type CashCategory } from '@/models/CashTransaction';
import { rs, type PaymentMethod } from '@/lib/money';
import type { ApiContext } from './api';
import { shiftForEntry } from './shifts';

export interface CashEntryInput {
  direction: 'in' | 'out';
  amount: number;
  method: PaymentMethod;
  category: CashCategory;
  kind: string;
  source?: { model: string; id: Types.ObjectId | string; label?: string };
  patientId?: Types.ObjectId | string;
  doctorId?: Types.ObjectId | string;
  departmentId?: Types.ObjectId | string;
  shiftId?: Types.ObjectId | string;
  note?: string;
}

/**
 * Adds one money movement to the ledger. Zero amounts are skipped.
 * Credit (khata) entries are recorded too, so reports can show credit given,
 * but cash-in-hand totals filter them out by method.
 */
export async function recordCash(
  ctx: Pick<ApiContext, 'businessId' | 'branchId' | 'user' | 'business'>,
  input: CashEntryInput,
  session?: ClientSession,
): Promise<void> {
  const amount = rs(input.amount);
  if (amount <= 0) return;
  // Tag the cashier's open shift (handover 6.12).
  const shiftId = input.shiftId ?? (await shiftForEntry(ctx, input.method, session));
  await CashTransaction.create(
    [
      {
        businessId: ctx.businessId,
        branchId: ctx.branchId,
        userId: ctx.user.id,
        at: new Date(),
        ...input,
        shiftId,
        amount,
      },
    ],
    { session },
  );
}
