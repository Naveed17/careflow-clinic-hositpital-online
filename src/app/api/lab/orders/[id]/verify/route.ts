import { withApi } from '@/lib/server/api';
import { verifyOrder } from '@/lib/server/lab';

export const POST = withApi({ module: 'lab' }, async (_req, ctx, params) => verifyOrder(ctx, params.id));
