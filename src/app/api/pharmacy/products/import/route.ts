import { parseBody, withApi } from '@/lib/server/api';
import { importProducts, importProductsSchema } from '@/lib/server/pharmacy';

/** Bulk add / update medicines from a CSV sheet (needs canStockAdjust). */
export const POST = withApi({ module: 'pharmacy' }, async (req, ctx) => importProducts(ctx, await parseBody(req, importProductsSchema)));
