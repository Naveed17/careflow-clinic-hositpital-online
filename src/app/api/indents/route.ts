import { withApi } from '@/lib/server/api';
import { listIndents } from '@/lib/server/nursing';

/** Open indents for the lab / pharmacy queues: ?kind=lab,radiology or ?kind=pharmacy */
export const GET = withApi({}, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  return listIndents(ctx, { status: u.get('status'), kind: u.get('kind') });
});
