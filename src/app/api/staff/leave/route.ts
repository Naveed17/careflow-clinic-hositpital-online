import { parseBody, withApi } from '@/lib/server/api';
import { createLeave, leaveSchema, listLeave } from '@/lib/server/staff';

export const GET = withApi({ module: 'staff' }, async (req, ctx) => listLeave(ctx, new URL(req.url).searchParams.get('status')));
export const POST = withApi({ module: 'staff' }, async (req, ctx) => createLeave(ctx, await parseBody(req, leaveSchema)));
