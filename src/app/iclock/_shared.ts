import 'server-only';

/** Plain-text reply, as ZK / AMT machines expect. */
export function text(body: string, status = 200) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export function callerIp(req: Request): string | null {
  const h = req.headers;
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || null;
}

/** Unknown serial: refuse, so the machine keeps its punches and sends them once it is registered. */
export const UNKNOWN = () => text('Unknown device: register its serial number in Staff → Attendance → Machines.', 403);
