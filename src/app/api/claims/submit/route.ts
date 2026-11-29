import { z } from 'zod';
import { parseBody, withApi } from '@/lib/server/api';
import { submitClaims } from '@/lib/server/payers';

/** Submit a batch of pending claims to the payer. */
export const POST = withApi({ module: 'panels' }, async (req, ctx) => {
  const b = await parseBody(req, z.object({ ids: z.array(z.string()).min(1).max(500), payerRef: z.string().trim().max(60).optional() }));
  return submitClaims(ctx, b.ids, b.payerRef || undefined);
});
