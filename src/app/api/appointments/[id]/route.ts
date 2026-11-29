import { parseBody, withApi } from '@/lib/server/api';
import { rescheduleAppointment, rescheduleSchema } from '@/lib/server/appointments';

export const PATCH = withApi({ module: 'appointments' }, async (req, ctx, params) =>
  rescheduleAppointment(ctx, params.id, await parseBody(req, rescheduleSchema)),
);
