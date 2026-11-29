import { withApi } from '@/lib/server/api';
import { shiftDetail } from '@/lib/server/shifts';

export const GET = withApi({ module: 'cash_shifts' }, async (_req, ctx, params) => shiftDetail(ctx, params.id));
