import { withApi } from '@/lib/server/api';
import { getSale } from '@/lib/server/pharmacy';

/** By id or invoice number (e.g. scanned from the receipt QR / typed I-0012). */
export const GET = withApi({ module: 'pharmacy' }, async (_req, ctx, params) => getSale(ctx, decodeURIComponent(params.id)));
