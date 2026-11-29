import { parseBody, withApi } from '@/lib/server/api';
import { bookAppointment, bookSchema, listAppointments } from '@/lib/server/appointments';
import { pkDate } from '@/lib/tz';

const isDate = (v: string | null) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

/** GET /api/appointments?from=&to=&doctorId= (defaults to today). */
export const GET = withApi({ module: 'appointments' }, async (req, ctx) => {
  const url = new URL(req.url);
  const from = isDate(url.searchParams.get('from')) ? url.searchParams.get('from')! : pkDate();
  const to = isDate(url.searchParams.get('to')) ? url.searchParams.get('to')! : from;
  return listAppointments(ctx, from, to, url.searchParams.get('doctorId'));
});

export const POST = withApi({ module: 'appointments' }, async (req, ctx) => bookAppointment(ctx, await parseBody(req, bookSchema)));
