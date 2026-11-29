'use client';

import type { BusinessSettingsView } from '@/lib/client-types';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import type { ShiftView, ShiftTotalsView } from './types';

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
const CATEGORY_LABEL: Record<string, string> = {
  opd: 'OPD',
  lab: 'Lab',
  ipd: 'IPD',
  er: 'Emergency',
  pharmacy: 'Pharmacy',
  walkin: 'Walk-in',
  credit: 'Khata',
  expense: 'Expenses',
  payout: 'Doctor payouts',
  other: 'Other',
};

/** X report (mid-shift, live) or Z report (closed) on the thermal printer (handover 6.12). */
export function shiftReportHtml(shift: ShiftView, totals: ShiftTotalsView, business: BusinessSettingsView): string {
  const width = business.settings.printerWidth === '58mm' ? 58 : 80;
  const z = shift.status === 'closed';
  const row = (l: string, v: string, b = false) => `<tr${b ? ' class="b"' : ''}><td>${esc(l)}</td><td class="r">${esc(v)}</td></tr>`;
  const methods = totals.byMethod
    .map((m) => row(`${PAYMENT_METHOD_LABEL[m.method as PaymentMethod] ?? m.method}`, `${formatRs(m.in)} / -${formatRs(m.out)}`))
    .join('');
  const cats = totals.byCategory.map((c) => row(CATEGORY_LABEL[c.category] ?? c.category, `${formatRs(c.in)} / -${formatRs(c.out)}`)).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${z ? 'Z' : 'X'} report</title>
<style>
  @page { size: ${width}mm auto; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: economy; print-color-adjust: economy; }
  html, body { background: #fff; color: #000; margin: 0; }
  body { width: ${width}mm; padding: 3mm ${width === 58 ? 2 : 4}mm; font: ${width === 58 ? 10 : 11}px/1.35 Arial, sans-serif; }
  .c { text-align: center; } h1 { font-size: 14px; margin: 0; } .t { font-weight: 700; font-size: 13px; letter-spacing: 1px; }
  .rule { border-top: 1px dashed #000; margin: 2mm 0; }
  table { width: 100%; border-collapse: collapse; } td { padding: 0.4mm 0; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; padding-left: 2mm; } .b td { font-weight: 700; }
  .sm { font-size: 9px; }
</style></head><body>
  <div class="c"><h1>${esc(business.name)}</h1><div class="t">${z ? 'Z REPORT · SHIFT CLOSED' : 'X REPORT · SHIFT OPEN'}</div></div>
  <div class="rule"></div>
  <table>
    ${row('Shift #', String(shift.shiftNumber))}
    ${row('Cashier', shift.userName ?? '')}
    ${row('Opened', formatPkDateTime(shift.openedAt))}
    ${shift.closedAt ? row('Closed', formatPkDateTime(shift.closedAt)) : row('Printed', formatPkDateTime(new Date()))}
  </table>
  <div class="rule"></div>
  <table>
    ${row('Opening float', formatRs(shift.openingFloat))}
    ${row('Cash in', formatRs(totals.cashIn))}
    ${row('Cash out (refunds, expenses)', `-${formatRs(totals.cashOut)}`)}
    ${row('Expected cash', formatRs(totals.expectedCash), true)}
    ${z ? row('Counted cash', formatRs(shift.countedCash ?? 0), true) : ''}
    ${z ? row((shift.difference ?? 0) < 0 ? 'SHORT' : (shift.difference ?? 0) > 0 ? 'OVER' : 'Difference', formatRs(Math.abs(shift.difference ?? 0)), true) : ''}
  </table>
  ${shift.closeNote ? `<div class="sm">Note: ${esc(shift.closeNote)}</div>` : ''}
  <div class="rule"></div>
  <div class="sm"><b>By method (in / out)</b></div>
  <table>${methods || row('No entries', '')}</table>
  <div class="rule"></div>
  <div class="sm"><b>By department (in / out)</b></div>
  <table>${cats || row('No entries', '')}</table>
  <div class="rule"></div>
  <div class="sm">${totals.entries} entries. Easypaisa / JazzCash are not in the drawer.</div>
  ${z && shift.approval?.status === 'approved' ? `<div class="sm">Approved by ${esc(shift.approval.byName)}</div>` : ''}
  <br><table><tr><td class="sm">Cashier sign ____________</td><td class="r sm">Checked ____________</td></tr></table>
</body></html>`;
}
