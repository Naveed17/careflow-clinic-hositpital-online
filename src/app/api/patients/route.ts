import { withApi, parseBody } from '@/lib/server/api';
import { createPatient, patientInputSchema, searchPatients } from '@/lib/server/patients';

/** GET /api/patients?q=… — search (or latest 20). Tokens screen needs it too. */
export const GET = withApi({}, async (req, ctx) => {
  const allowed = ['patients', 'tokens', 'appointments', 'admissions', 'emergency', 'pharmacy', 'ot', 'doctor_panel'] as const;
  if (!allowed.some((m) => ctx.session.modules.includes(m))) {
    return Response.json({ error: 'You do not have access to patients.' }, { status: 403 });
  }
  const url = new URL(req.url);
  const q = url.searchParams.get('q') ?? '';
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') ?? 20)));
  return searchPatients(ctx, q, limit);
});

export const POST = withApi({}, async (req, ctx) => {
  if (!ctx.session.modules.includes('patients') && !ctx.session.modules.includes('tokens')) {
    return Response.json({ error: 'You cannot register patients.' }, { status: 403 });
  }
  const input = await parseBody(req, patientInputSchema);
  return createPatient(ctx, input);
});
