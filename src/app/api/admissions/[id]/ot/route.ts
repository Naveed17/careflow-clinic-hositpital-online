import { parseBody, withApi } from '@/lib/server/api';
import { requireAnyModule } from '@/lib/server/anyModule';
import { bookProcedure, bookSchema } from '@/lib/server/procedures';

/** Book OT / procedure for this admission. */
export const POST = withApi({}, async (req, ctx, params) => {
  requireAnyModule(ctx, 'admissions', 'emergency', 'ot');
  return bookProcedure(ctx, { admissionId: params.id }, await parseBody(req, bookSchema));
});
