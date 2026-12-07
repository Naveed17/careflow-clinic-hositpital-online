import { withApi } from '@/lib/server/api';
import { stockSummary } from '@/lib/server/pharmacy';

/** Expiry risk, low / out of stock and this month's write-offs for this branch. */
export const GET = withApi({ module: 'pharmacy' }, async (_req, ctx) => stockSummary(ctx));
