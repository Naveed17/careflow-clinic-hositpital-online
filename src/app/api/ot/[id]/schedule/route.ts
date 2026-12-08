import { parseBody, withApi } from '@/lib/server/api';
import { bookSchema, scheduleRequest, targetSchema } from '@/lib/server/procedures';

/** Schedule a doctor's request: room, time, team; bill to an admission, a token, or neither yet (admit later). */
export const POST = withApi({ module: 'ot' }, async (req, ctx, params) => {
  const { admissionId, tokenId, ...input } = await parseBody(req, bookSchema.merge(targetSchema.omit({ patientId: true })));
  return scheduleRequest(ctx, params.id, { admissionId, tokenId }, input);
});
