import { parseBody, withApi } from '@/lib/server/api';
import { otRoomSchema, saveOtRoom } from '@/lib/server/ipd';

export const PATCH = withApi({}, async (req, ctx, params) => saveOtRoom(ctx, await parseBody(req, otRoomSchema), params.id));
