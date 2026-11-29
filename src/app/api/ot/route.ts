import { z } from 'zod';
import { parseBody, withApi } from '@/lib/server/api';
import { bookProcedure, bookSchema, procedureSchedule } from '@/lib/server/procedures';
import { pkDate } from '@/lib/tz';

const isDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

/** Schedule / calendar: ?from=&to=&unit=ot|minor_ot|cath_lab|derm */
export const GET = withApi({ module: 'ot' }, async (req, ctx) => {
  const u = new URL(req.url).searchParams;
  const from = isDate(u.get('from')) ? u.get('from')! : pkDate();
  const to = isDate(u.get('to')) ? u.get('to')! : from;
  return procedureSchedule(ctx, from, to, u.get('unit'));
});

/** Minor OT / Derm / day case from an OPD token (billed on the token). */
export const POST = withApi({ module: 'ot' }, async (req, ctx) => {
  const body = await parseBody(req, bookSchema.extend({ tokenId: z.string().min(1) }));
  const { tokenId, ...input } = body;
  return bookProcedure(ctx, { tokenId }, input);
});
