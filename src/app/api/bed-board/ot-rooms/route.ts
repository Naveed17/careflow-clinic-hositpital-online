import { parseBody, withApi } from '@/lib/server/api';
import { otRoomSchema, saveOtRoom } from '@/lib/server/ipd';

export const POST = withApi({}, async (req, ctx) => saveOtRoom(ctx, await parseBody(req, otRoomSchema)));
