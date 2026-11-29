import { ApiError, withApi } from '@/lib/server/api';
import { doctorSlots } from '@/lib/server/appointments';

/** GET /api/appointments/slots?doctorId=&date= */
export const GET = withApi({ module: 'appointments' }, async (req, ctx) => {
  const url = new URL(req.url);
  const doctorId = url.searchParams.get('doctorId');
  const date = url.searchParams.get('date');
  if (!doctorId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError(400, 'doctorId and date are required.');
  return doctorSlots(ctx, doctorId, date);
});
