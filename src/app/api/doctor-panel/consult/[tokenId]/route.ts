import { parseBody, withApi } from '@/lib/server/api';
import { consultation, prescriptionInput, savePrescription } from '@/lib/server/prescriptions';

export const GET = withApi({ module: 'doctor_panel' }, async (_req, ctx, params) => consultation(ctx, params.tokenId));

export const PUT = withApi({ module: 'doctor_panel' }, async (req, ctx, params) =>
  savePrescription(ctx, params.tokenId, await parseBody(req, prescriptionInput)),
);
