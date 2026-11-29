import { withApi } from '@/lib/server/api';
import { nursingBoard } from '@/lib/server/nursing';

export const GET = withApi({}, async (_req, ctx) => nursingBoard(ctx));
