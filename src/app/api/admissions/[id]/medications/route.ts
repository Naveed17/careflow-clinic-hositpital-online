import { parseBody, withApi } from '@/lib/server/api';
import { medOrderSchema, orderMedication } from '@/lib/server/nursing';

export const POST = withApi({}, async (req, ctx, params) => orderMedication(ctx, params.id, await parseBody(req, medOrderSchema)));
