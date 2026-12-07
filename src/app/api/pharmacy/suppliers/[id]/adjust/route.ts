import { parseBody, withApi } from '@/lib/server/api';
import { adjustSupplier, supplierAdjustSchema } from '@/lib/server/pharmacy';

/** Correct a supplier balance with a reason (no cash moves). */
export const POST = withApi({ module: 'pharmacy' }, async (req, ctx, params) => adjustSupplier(ctx, params.id, await parseBody(req, supplierAdjustSchema)));
