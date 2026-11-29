import { parseBody } from '@/lib/server/api';
import { invoiceSchema, sendInvoice, withAdmin } from '@/lib/server/admin';

export const POST = withAdmin(async (req, admin, params) => sendInvoice(admin, params.id, await parseBody(req, invoiceSchema)));
