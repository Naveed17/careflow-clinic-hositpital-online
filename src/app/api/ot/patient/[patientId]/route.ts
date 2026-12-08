import { withApi } from '@/lib/server/api';
import { patientBillTargets } from '@/lib/server/procedures';

/** Open admission and recent OPD tokens this patient's OT case can bill to. */
export const GET = withApi({ module: 'ot' }, async (_req, ctx, params) => patientBillTargets(ctx, params.patientId));
