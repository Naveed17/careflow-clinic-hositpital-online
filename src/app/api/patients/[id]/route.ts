import { ApiError, objectId, parseBody, withApi } from '@/lib/server/api';
import { patientInputSchema, updatePatient } from '@/lib/server/patients';
import { Patient } from '@/models/Patient';
import { Token } from '@/models/Token';
import { serializeTokens } from '@/lib/server/opd';

/** Patient + recent visits (tokens) for the profile page. */
export const GET = withApi({ module: 'patients' }, async (_req, ctx, params) => {
  const patient = await Patient.findOne({ _id: objectId(params.id), businessId: ctx.businessId, isDeleted: false }).lean();
  if (!patient) throw new ApiError(404, 'Patient not found.');
  const tokens = await Token.find({ businessId: ctx.businessId, patientId: patient._id }).sort({ createdAt: -1 }).limit(50).lean();
  return { patient, visits: await serializeTokens(ctx, tokens) };
});

export const PATCH = withApi({ module: 'patients' }, async (req, ctx, params) => {
  const input = await parseBody(req, patientInputSchema);
  return updatePatient(ctx, params.id, input);
});
