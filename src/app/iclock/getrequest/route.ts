import { autoMark, deviceForSerial } from '@/lib/server/biometricDevices';
import { callerIp, text, UNKNOWN } from '../_shared';

/** The machine asks every few seconds whether there is a command for it. We send none. */
export async function GET(req: Request) {
  const sn = new URL(req.url).searchParams.get('SN') ?? '';
  try {
    const device = await deviceForSerial(sn, callerIp(req));
    if (!device) return UNKNOWN();
    await autoMark(device); // at most every 15 minutes
    return text('OK');
  } catch (err) {
    console.error('[iclock] getrequest', sn, err);
    return text('OK');
  }
}
