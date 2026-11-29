import { parseBody, withApi } from '@/lib/server/api';
import { advanceSchema, giveAdvance, listAdvances } from '@/lib/server/staff';

export const GET = withApi({ module: 'staff' }, async (req, ctx) => listAdvances(ctx, new URL(req.url).searchParams.get('staffId')));
export const POST = withApi({ module: 'staff' }, async (req, ctx) => giveAdvance(ctx, await parseBody(req, advanceSchema)));
