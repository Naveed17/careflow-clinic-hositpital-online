import { objectId, withApi } from '@/lib/server/api';
import { deleteClearance } from '@/lib/server/dialysis';

export const DELETE = withApi({ module: 'ot' }, async (_req, ctx, params) => deleteClearance(ctx, String(objectId(params.id, 'clearance'))));
