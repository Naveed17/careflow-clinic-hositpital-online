import { withApi } from '@/lib/server/api';
import { openShiftOf } from '@/lib/server/shifts';

/** GET /api/cash-shifts/mine — is my cash shift open? (Issue Token checks this first.) */
export const GET = withApi({}, async (_req, ctx) => {
  const shift = await openShiftOf(ctx);
  return { open: Boolean(shift), shiftNumber: shift?.shiftNumber ?? null };
});
