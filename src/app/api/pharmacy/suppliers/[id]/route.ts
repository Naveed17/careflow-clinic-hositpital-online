import { parseBody, withApi } from '@/lib/server/api';
import { saveSupplier, supplierLedger, supplierSchema } from '@/lib/server/pharmacy';

/** Supplier + ledger (purchases and payments). */
export const GET = withApi({ module: 'pharmacy' }, async (_req, ctx, params) => supplierLedger(ctx, params.id));
export const PATCH = withApi({ module: 'pharmacy' }, async (req, ctx, params) => saveSupplier(ctx, await parseBody(req, supplierSchema), params.id));
