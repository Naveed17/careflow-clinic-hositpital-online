import { parseBody, withApi } from '@/lib/server/api';
import { bookProcedure, bookSchema, procedureRequests, procedureSchedule, targetSchema } from '@/lib/server/procedures';
import { pkDate } from '@/lib/tz';

const isDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

/** Schedule / calendar: ?from=&to=&unit=ot|minor_ot|cath_lab|derm. ?view=requests: doctor-advised, not yet scheduled. */
export const GET = withApi({ module: 'ot' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  if (u.get('view') === 'requests') return procedureRequests(ctx);
  const from = isDate(u.get('from')) ? u.get('from')! : pkDate();
  const to = isDate(u.get('to')) ? u.get('to')! : from;
  return procedureSchedule(ctx, from, to, u.get('unit'));
});

/** Book from OT: on an admission, an OPD token, or just the patient (booked before admission). */
export const POST = withApi({ module: 'ot' }, async (req, ctx) => {
  const { admissionId, tokenId, patientId, ...input } = await parseBody(req, bookSchema.merge(targetSchema));
  return bookProcedure(ctx, { admissionId, tokenId, patientId }, input);
});
