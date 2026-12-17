import { parseBody, withApi } from '@/lib/server/api';
import { deviceSchema, listDevices, saveDevice } from '@/lib/server/biometricDevices';

/** Attendance machines that push punches live (ADMS). */
export const GET = withApi({ module: 'staff' }, async (_req, ctx) => listDevices(ctx));
export const POST = withApi({ module: 'staff' }, async (req, ctx) => saveDevice(ctx, await parseBody(req, deviceSchema)));
