import { parseBody, withApi } from '@/lib/server/api';
import { listStaff, saveStaff, staffSchema } from '@/lib/server/staff';

export const GET = withApi({ module: 'staff' }, async (req, ctx) => listStaff(ctx, new URL(req.url).searchParams.get('all') === '1'));
export const POST = withApi({ module: 'staff' }, async (req, ctx) => saveStaff(ctx, await parseBody(req, staffSchema)));
