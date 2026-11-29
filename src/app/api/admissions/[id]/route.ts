import { withApi } from '@/lib/server/api';
import { HOSPITAL_MODULES, requireAnyModule } from '@/lib/server/anyModule';
import { admissionDetail } from '@/lib/server/ipd';

export const GET = withApi({}, async (_req, ctx, params) => {
  requireAnyModule(ctx, ...HOSPITAL_MODULES);
  return admissionDetail(ctx, params.id);
});
