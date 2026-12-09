import { parseBody, withApi } from '@/lib/server/api';
import { bulkSchema, bulkStatus } from '@/lib/server/dialysis';

/** Set docs scanned / docs submitted / cheque released on many register rows. */
export const POST = withApi({ module: 'ot' }, async (req, ctx) => bulkStatus(ctx, await parseBody(req, bulkSchema)));
