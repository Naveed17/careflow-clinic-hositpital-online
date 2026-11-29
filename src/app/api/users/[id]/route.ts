import { parseBody, withApi } from '@/lib/server/api';
import { updateUser, updateUserSchema } from '@/lib/server/users';

export const PATCH = withApi({}, async (req, ctx, params) => updateUser(ctx, params.id, await parseBody(req, updateUserSchema)));
