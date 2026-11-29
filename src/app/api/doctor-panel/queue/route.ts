import { withApi } from '@/lib/server/api';
import { doctorQueue } from '@/lib/server/prescriptions';

/** GET /api/doctor-panel/queue?doctorId=&date= (a doctor login always gets their own). */
export const GET = withApi({ module: 'doctor_panel' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  return doctorQueue(ctx, u.get('doctorId'), u.get('date'));
});
