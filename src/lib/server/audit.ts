import 'server-only';
import { AuditLog } from '@/models/AuditLog';
import type { ApiContext } from './api';

export interface AuditInput {
  action: string; // e.g. token.refund, token.cancel, settings.update
  entity: string; // e.g. Token
  entityId?: string;
  entityLabel?: string;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string;
}

/** Writes one audit row. Never throws: a failed log must not fail the user's action. */
export async function writeAudit(ctx: Pick<ApiContext, 'businessId' | 'branchId' | 'user'>, input: AuditInput): Promise<void> {
  try {
    await AuditLog.create({
      businessId: ctx.businessId,
      branchId: ctx.branchId,
      userId: ctx.user.id,
      userName: ctx.user.name,
      userRole: ctx.user.role,
      ...input,
      at: new Date(),
    });
  } catch (err) {
    console.error('[audit] failed to write', input.action, err);
  }
}
