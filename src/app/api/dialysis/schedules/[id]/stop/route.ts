import { withApi } from '@/lib/server/api';
import { stopSchedule } from '@/lib/server/dialysis';

export const POST = withApi({ module: 'ot' }, async (_req, ctx, params) => stopSchedule(ctx, params.id));
