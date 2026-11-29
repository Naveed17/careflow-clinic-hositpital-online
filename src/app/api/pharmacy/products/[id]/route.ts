import { z } from 'zod';
import { parseBody, withApi } from '@/lib/server/api';
import { deleteProduct, productSchema, saveProduct } from '@/lib/server/pharmacy';

export const PATCH = withApi({ module: 'pharmacy' }, async (req, ctx, params) => saveProduct(ctx, await parseBody(req, productSchema), params.id));

/** Soft delete; needs canStockAdjust. */
export const DELETE = withApi({ module: 'pharmacy' }, async (req, ctx, params) => {
  const { reason } = await parseBody(req, z.object({ reason: z.string().trim().min(3, 'write a reason').max(200) }));
  return deleteProduct(ctx, params.id, reason);
});
