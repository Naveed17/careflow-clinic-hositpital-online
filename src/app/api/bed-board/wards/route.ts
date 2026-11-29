import { parseBody, withApi } from '@/lib/server/api';
import { saveWard, wardSchema } from '@/lib/server/ipd';

export const POST = withApi({ module: 'bed_board' }, async (req, ctx) => saveWard(ctx, await parseBody(req, wardSchema)));
