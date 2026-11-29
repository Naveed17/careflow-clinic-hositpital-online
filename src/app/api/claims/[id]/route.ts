import { parseBody, withApi } from '@/lib/server/api';
import { actOnClaim, claimActionSchema } from '@/lib/server/payers';

export const POST = withApi({ module: 'panels' }, async (req, ctx, params) => actOnClaim(ctx, params.id, await parseBody(req, claimActionSchema)));
