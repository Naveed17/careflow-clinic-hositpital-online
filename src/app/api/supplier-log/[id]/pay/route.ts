import { parseBody, withApi } from '@/lib/server/api';
import { paySupplier, supplierPaymentSchema } from '@/lib/server/pharmacy';

/** Pay a supplier from the Supplier Log (accountant has this module but not Pharmacy). */
export const POST = withApi({ module: 'supplier_log' }, async (req, ctx, params) => paySupplier(ctx, params.id, await parseBody(req, supplierPaymentSchema)));
