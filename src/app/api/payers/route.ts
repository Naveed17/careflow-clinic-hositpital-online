import { parseBody, withApi } from '@/lib/server/api';
import { listPayers, payerSchema, savePayer } from '@/lib/server/payers';

/** Payer master (phase 5). List is open to logged-in users (token / admit forms pick from it). */
export const GET = withApi({}, async (req, ctx) => listPayers(ctx, new URL(req.url).searchParams.get('all') === '1'));
export const POST = withApi({ module: 'panels' }, async (req, ctx) => savePayer(ctx, await parseBody(req, payerSchema)));
