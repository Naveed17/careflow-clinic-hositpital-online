import { rs } from './money';

/** Procedure billing rules (handover phase 8). Pure, shared by server and tests. */
export const UNIT_LABEL: Record<string, string> = { ot: 'OT', minor_ot: 'Minor OT', cath_lab: 'Cath Lab', derm: 'Derm', dialysis: 'Dialysis' };
export const TEAM_ROLE_LABEL: Record<string, string> = {
  anaesthetist: 'Anaesthetist',
  assistant: 'Assistant surgeon',
  scrub_nurse: 'Scrub nurse',
  technician: 'Technician',
  other: 'Other',
};

export interface ProcedureLine {
  kind: 'procedure' | 'other';
  label: string;
  doctorId?: string;
  price: number;
}

/**
 * Bill lines when a procedure is completed: the main charge (surgeon), one
 * line per paid team member (their doctor earns per their OT rule), one per
 * implant (price × quantity, nobody's commission). On an OPD token every line
 * is a "procedure" line; on an admission implants are "other".
 */
export function procedureLines(
  p: {
    name: string;
    unit: string;
    surgeonId: string;
    charge: number;
    team: { role?: string; doctorId?: string; name?: string; fee?: number }[];
    implants: { name: string; serial?: string; lot?: string; quantity?: number; price?: number }[];
  },
  target: 'admission' | 'token',
): ProcedureLine[] {
  const unit = UNIT_LABEL[p.unit] ?? 'OT';
  const lines: ProcedureLine[] = [{ kind: 'procedure', label: `${unit}: ${p.name}`, doctorId: p.surgeonId, price: rs(p.charge) }];
  for (const t of p.team) {
    if (!(rs(t.fee ?? 0) > 0)) continue;
    lines.push({ kind: 'procedure', label: `${unit} ${TEAM_ROLE_LABEL[t.role ?? 'other'] ?? 'team'}: ${t.name ?? ''}`.trim(), doctorId: t.doctorId, price: rs(t.fee ?? 0) });
  }
  for (const i of p.implants) {
    const price = rs((i.price ?? 0) * (i.quantity ?? 1));
    if (price <= 0) continue;
    const tag = [i.serial && `S/N ${i.serial}`, i.lot && `Lot ${i.lot}`].filter(Boolean).join(', ');
    lines.push({ kind: target === 'token' ? 'procedure' : 'other', label: `Implant: ${i.name}${(i.quantity ?? 1) > 1 ? ` ×${i.quantity}` : ''}${tag ? ` (${tag})` : ''}`, price });
  }
  return lines;
}

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** PKT weekday (0 = Sunday) of a YYYY-MM-DD date. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

/** Next dialyzer use number; a new dialyzer starts at 1, and past the limit it must be changed. */
export function nextDialyzerUse(lastUse: number | null | undefined, sameDialyzer: boolean, maxReuse: number): { use: number; mustChange: boolean } {
  const use = sameDialyzer && lastUse ? lastUse + 1 : 1;
  return { use, mustChange: use > maxReuse };
}
