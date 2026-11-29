import { withApi } from '@/lib/server/api';
import { HOSPITAL_MODULES, requireAnyModule } from '@/lib/server/anyModule';
import { bedBoard } from '@/lib/server/ipd';

export const GET = withApi({}, async (_req, ctx) => {
  requireAnyModule(ctx, ...HOSPITAL_MODULES);
  return bedBoard(ctx);
});
