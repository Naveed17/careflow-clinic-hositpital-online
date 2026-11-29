import { withApi } from '@/lib/server/api';
import { openAdmissions } from '@/lib/server/pharmacy';

/** For "charge to ward" at the POS (hospital only). */
export const GET = withApi({ module: 'pharmacy' }, async (_req, ctx) => (ctx.business.type === 'hospital' ? openAdmissions(ctx) : []));
