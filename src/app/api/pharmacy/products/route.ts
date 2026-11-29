import { parseBody, withApi } from '@/lib/server/api';
import { findByBarcode, listProducts, productSchema, saveProduct } from '@/lib/server/pharmacy';

/** GET ?q=&filter=low|expiring|expired|in_stock  or  ?barcode= */
export const GET = withApi({ module: 'pharmacy' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const code = u.get('barcode');
  if (code) return { product: await findByBarcode(ctx, code) };
  return listProducts(ctx, { search: u.get('q'), filter: u.get('filter'), limit: Number(u.get('limit') ?? 300) });
});

export const POST = withApi({ module: 'pharmacy' }, async (req, ctx) => saveProduct(ctx, await parseBody(req, productSchema)));
