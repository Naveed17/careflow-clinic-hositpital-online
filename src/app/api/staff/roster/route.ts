import { parseBody, withApi } from '@/lib/server/api';
import { rosterFor, rosterSchema, saveRoster } from '@/lib/server/staff';
import { pkDate } from '@/lib/tz';

export const GET = withApi({ module: 'staff' }, async (req, ctx) => rosterFor(ctx, new URL(req.url).searchParams.get('from') || pkDate()));
export const POST = withApi({ module: 'staff' }, async (req, ctx) => saveRoster(ctx, await parseBody(req, rosterSchema)));
