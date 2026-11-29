import { parseBody, withApi } from '@/lib/server/api';
import { requireAnyModule } from '@/lib/server/anyModule';
import { attachPackage, attachPackageSchema } from '@/lib/server/ipd';

/** Put the admission on a package, or { packageId: null } to remove it. */
export const POST = withApi({}, async (req, ctx, params) => {
  requireAnyModule(ctx, 'admissions', 'emergency');
  return attachPackage(ctx, params.id, await parseBody(req, attachPackageSchema));
});
