import { parseBody, withApi } from '@/lib/server/api';
import { adjustSchema, adjustStock } from '@/lib/server/pharmacy';

/** Stock count correction (canStockAdjust) or damage / expiry write-off (canWriteOffDamage). */
export const POST = withApi({ module: 'pharmacy' }, async (req, ctx, params) => adjustStock(ctx, params.id, await parseBody(req, adjustSchema)));
