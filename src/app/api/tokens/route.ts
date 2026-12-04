import { ApiError, parseBody, withApi } from '@/lib/server/api';
import { openShiftOf } from '@/lib/server/shifts';
import { createToken, createTokenSchema, serializeTokens } from '@/lib/server/opd';
import { Token } from '@/models/Token';
import { Doctor } from '@/models/Doctor';
import { pkDate } from '@/lib/tz';

/**
 * GET /api/tokens?date=YYYY-MM-DD&doctorId=…
 * A doctor with a login sees only their own queue (CareFlow behaviour).
 */
export const GET = withApi({ module: 'tokens' }, async (req, ctx) => {
  const url = new URL(req.url);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('date') ?? '') ? url.searchParams.get('date')! : pkDate();
  const filter: Record<string, unknown> = { businessId: ctx.businessId, branchId: ctx.branchId, date };
  const doctorId = url.searchParams.get('doctorId');
  if (doctorId && doctorId !== 'ALL') filter.doctorId = doctorId;
  if (ctx.user.role === 'doctor') {
    const me = await Doctor.findOne({ businessId: ctx.businessId, userId: ctx.user.id }).select('_id').lean();
    if (me) filter.doctorId = me._id;
  }
  const tokens = await Token.find(filter).sort({ tokenNumber: 1, createdAt: 1 }).lean();
  return serializeTokens(ctx, tokens);
});

export const POST = withApi({ module: 'tokens' }, async (req, ctx) => {
  // The counter issues tokens only from an open cash shift (whoever issues it owns the money).
  if (!(await openShiftOf(ctx))) throw new ApiError(400, 'Open your cash shift first (Cash Shifts), then issue the token.');
  const token = await createToken(ctx, await parseBody(req, createTokenSchema));
  const [out] = await serializeTokens(ctx, [token]);
  return out;
});
