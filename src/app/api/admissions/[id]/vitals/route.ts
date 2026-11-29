import { parseBody, withApi } from '@/lib/server/api';
import { requireAnyModule } from '@/lib/server/anyModule';
import { addVitals, vitalsSchema } from '@/lib/server/ipd';

/** Add a vitals entry. */
export const POST = withApi({}, async (req, ctx, params) => {
  requireAnyModule(ctx, 'admissions', 'emergency');
  return addVitals(ctx, params.id, await parseBody(req, vitalsSchema));
});
