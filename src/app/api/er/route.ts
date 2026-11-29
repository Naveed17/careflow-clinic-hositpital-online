import { parseBody, withApi } from '@/lib/server/api';
import { registerEr, erSchema } from '@/lib/server/ipd';

/** Quick ER registration. */
export const POST = withApi({ module: 'emergency' }, async (req, ctx) => registerEr(ctx, await parseBody(req, erSchema)));
