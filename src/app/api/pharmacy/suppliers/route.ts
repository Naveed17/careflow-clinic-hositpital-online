import { parseBody, withApi } from '@/lib/server/api';
import { listSuppliers, saveSupplier, supplierSchema } from '@/lib/server/pharmacy';

export const GET = withApi({ module: 'pharmacy' }, async (_req, ctx) => listSuppliers(ctx));
export const POST = withApi({ module: 'pharmacy' }, async (req, ctx) => saveSupplier(ctx, await parseBody(req, supplierSchema)));
