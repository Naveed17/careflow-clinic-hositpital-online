import { parseBody, withApi } from '@/lib/server/api';
import { HOSPITAL_MODULES, requireAnyModule } from '@/lib/server/anyModule';
import { admit, admitSchema, listAdmissions } from '@/lib/server/ipd';

/** GET /api/admissions?status=admitted|discharged&kind=ipd|er&q= */
export const GET = withApi({}, async (req, ctx) => {
  requireAnyModule(ctx, ...HOSPITAL_MODULES);
  const u = new URL(req.url).searchParams;
  return listAdmissions(ctx, { status: u.get('status'), kind: u.get('kind'), search: u.get('q') });
});

export const POST = withApi({ module: 'admissions' }, async (req, ctx) => admit(ctx, await parseBody(req, admitSchema)));
