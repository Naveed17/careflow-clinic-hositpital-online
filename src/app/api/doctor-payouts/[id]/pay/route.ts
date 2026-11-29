import { parseBody, withApi } from '@/lib/server/api';
import { payDoctor, paySchema } from '@/lib/server/commission';

export const POST = withApi({ module: 'doctor_payouts' }, async (req, ctx, params) => payDoctor(ctx, params.id, await parseBody(req, paySchema)));
