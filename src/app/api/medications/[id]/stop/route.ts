import { withApi } from '@/lib/server/api';
import { stopMedication } from '@/lib/server/nursing';

export const POST = withApi({}, async (_req, ctx, params) => stopMedication(ctx, params.id));
