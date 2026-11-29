import { parseBody, withApi } from '@/lib/server/api';
import { paySupplier, supplierPaymentSchema } from '@/lib/server/pharmacy';

export const POST = withApi({ module: 'pharmacy' }, async (req, ctx, params) => paySupplier(ctx, params.id, await parseBody(req, supplierPaymentSchema)));
