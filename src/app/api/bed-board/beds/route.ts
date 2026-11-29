import { parseBody, withApi } from '@/lib/server/api';
import { bedSchema, saveBed } from '@/lib/server/ipd';

export const POST = withApi({ module: 'bed_board' }, async (req, ctx) => saveBed(ctx, await parseBody(req, bedSchema)));
