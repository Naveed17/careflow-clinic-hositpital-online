import 'server-only';
import { ApiError, type ApiContext } from './api';

/**
 * Phase 10: per-user limits on top of yes/no permissions. A refund larger than
 * the user's limit needs the owner or a manager (they have no limit).
 */
export function checkRefundLimit(ctx: ApiContext, amount: number): void {
  const max = ctx.session.sessionUser.permissions.maxRefundAmount ?? 0;
  if (max > 0 && amount > max) {
    throw new ApiError(403, `You can refund up to Rs. ${max} at a time. Ask the owner or a manager for Rs. ${amount}.`);
  }
}
