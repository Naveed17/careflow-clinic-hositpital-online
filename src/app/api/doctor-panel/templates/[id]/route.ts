import { withApi } from '@/lib/server/api';
import { deleteTemplate } from '@/lib/server/prescriptions';

export const DELETE = withApi({ module: 'doctor_panel' }, async (_req, ctx, params) => deleteTemplate(ctx, params.id));
