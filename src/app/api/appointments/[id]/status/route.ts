import { parseBody, withApi } from '@/lib/server/api';
import { setAppointmentStatus, statusSchema } from '@/lib/server/appointments';

export const POST = withApi({ module: 'appointments' }, async (req, ctx, params) =>
  setAppointmentStatus(ctx, params.id, await parseBody(req, statusSchema)),
);
