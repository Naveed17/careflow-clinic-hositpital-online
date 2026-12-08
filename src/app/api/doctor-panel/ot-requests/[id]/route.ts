import { withApi } from '@/lib/server/api';
import { withdrawRequest } from '@/lib/server/procedures';

/** Withdraw a request OT has not scheduled yet. */
export const DELETE = withApi({ module: 'doctor_panel' }, async (_req, ctx, params) => withdrawRequest(ctx, params.id));
