import { parseBody, withApi } from '@/lib/server/api';
import { dischargeMedsSchema, saveDischargeMeds } from '@/lib/server/nursing';

export const PUT = withApi({}, async (req, ctx, params) => saveDischargeMeds(ctx, params.id, await parseBody(req, dischargeMedsSchema)));
