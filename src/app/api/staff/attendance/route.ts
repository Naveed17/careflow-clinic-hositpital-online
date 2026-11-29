import { parseBody, withApi } from '@/lib/server/api';
import { attendanceFor, attendanceSchema, saveAttendance } from '@/lib/server/staff';
import { pkDate } from '@/lib/tz';

export const GET = withApi({ module: 'staff' }, async (req, ctx) => attendanceFor(ctx, new URL(req.url).searchParams.get('date') || pkDate()));
export const POST = withApi({ module: 'staff' }, async (req, ctx) => saveAttendance(ctx, await parseBody(req, attendanceSchema)));
