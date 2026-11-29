import { withApi } from '@/lib/server/api';
import { payoutSummary } from '@/lib/server/commission';

export const GET = withApi({ module: 'doctor_payouts' }, async (_req, ctx) => payoutSummary(ctx));
