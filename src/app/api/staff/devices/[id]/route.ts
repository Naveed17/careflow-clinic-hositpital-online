import { parseBody, withApi } from '@/lib/server/api';
import { deleteDevice, deviceSchema, saveDevice } from '@/lib/server/biometricDevices';

export const PATCH = withApi({ module: 'staff' }, async (req, ctx, params) => saveDevice(ctx, await parseBody(req, deviceSchema), params.id));
export const DELETE = withApi({ module: 'staff' }, async (_req, ctx, params) => deleteDevice(ctx, params.id));
