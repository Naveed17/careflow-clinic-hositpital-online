import { parseBody, withApi } from '@/lib/server/api';
import { createUser, createUserSchema, listUsers } from '@/lib/server/users';

/** Users & Access. Needs canManageStaff (owner/manager by default), checked inside. */
export const GET = withApi({}, async (_req, ctx) => listUsers(ctx));

export const POST = withApi({}, async (req, ctx) => createUser(ctx, await parseBody(req, createUserSchema)));
