import { withApi } from '@/lib/server/api';
import { patientTimeline } from '@/lib/server/timeline';

/** Patient 360 timeline (phase 10). */
export const GET = withApi({ module: 'patients' }, async (_req, ctx, params) => patientTimeline(ctx, params.id));
