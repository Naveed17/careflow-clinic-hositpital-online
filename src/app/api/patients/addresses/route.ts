import { withApi } from '@/lib/server/api';
import { addressSuggestions } from '@/lib/server/patients';

/** GET /api/patients/addresses?q=… — addresses already used, for the address picker. */
export const GET = withApi({}, async (req, ctx) => {
  if (!ctx.session.modules.includes('patients') && !ctx.session.modules.includes('tokens')) {
    return Response.json({ error: 'You do not have access to patients.' }, { status: 403 });
  }
  const q = new URL(req.url).searchParams.get('q') ?? '';
  return addressSuggestions(ctx, q.slice(0, 100));
});
