import { withApi } from '@/lib/server/api';
import { claimsAging } from '@/lib/server/payers';

export const GET = withApi({ module: 'panels' }, async (_req, ctx) => claimsAging(ctx));
