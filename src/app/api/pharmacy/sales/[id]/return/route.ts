import { parseBody, withApi } from '@/lib/server/api';
import { returnSale, returnSchema } from '@/lib/server/pharmacy';

export const POST = withApi({ module: 'pharmacy' }, async (req, ctx, params) => returnSale(ctx, params.id, await parseBody(req, returnSchema)));
