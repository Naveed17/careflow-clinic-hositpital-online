import { parseBody, withApi } from '@/lib/server/api';
import { releasePending, releaseSchema } from '@/lib/server/commission';

export const POST = withApi({ module: 'doctor_payouts' }, async (req, ctx, params) => releasePending(ctx, params.id, await parseBody(req, releaseSchema)));
