import { admsOptions } from '@/lib/biometric';
import { deviceForSerial, receivePunches } from '@/lib/server/biometricDevices';
import { callerIp, text, UNKNOWN } from '../_shared';

/**
 * ZKTeco ADMS / push protocol (AMT machines too). Set on the machine:
 * Menu → Comm → Cloud Server / ADMS → server address = this site, port 80/443.
 *
 * GET  /iclock/cdata?SN=…&options=all  → options (push attendance in real time)
 * POST /iclock/cdata?SN=…&table=ATTLOG → punches, one per line: PIN \t YYYY-MM-DD HH:MM:SS \t …
 */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const sn = u.get('SN') ?? '';
  try {
    const device = await deviceForSerial(sn, callerIp(req), u.get('pushver'));
    if (!device) return UNKNOWN();
    return text(admsOptions(device.serialNumber, device.attlogStamp));
  } catch (err) {
    console.error('[iclock] handshake', sn, err);
    return text('ERROR', 500);
  }
}

export async function POST(req: Request) {
  const u = new URL(req.url).searchParams;
  const sn = u.get('SN') ?? '';
  const table = (u.get('table') ?? '').toUpperCase();
  try {
    const device = await deviceForSerial(sn, callerIp(req));
    if (!device) return UNKNOWN();
    const body = await req.text();
    if (table === 'ATTLOG') {
      const r = await receivePunches(device, body, u.get('Stamp'));
      return text(`OK: ${r.read}`);
    }
    // OPERLOG, user info, photos…: not needed, but say OK so the machine moves on.
    return text(`OK: ${body ? body.split(/\r?\n/).filter(Boolean).length : 0}`);
  } catch (err) {
    console.error('[iclock] upload', sn, table, err);
    // Not OK → the machine keeps the punches and tries again later.
    return text('ERROR', 500);
  }
}
