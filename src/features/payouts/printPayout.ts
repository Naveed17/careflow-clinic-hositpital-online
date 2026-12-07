'use client';

import type { BusinessSettingsView } from '@/lib/client-types';
import { COMMISSION_CATEGORY_LABEL } from '@/lib/commission';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import type { EarningView, PayoutView } from './types';

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Doctor payout slip DP-0001 (A5, handover 6.11 / 6.18). */
export function payoutSlipHtml(p: PayoutView, lines: EarningView[], business: BusinessSettingsView): string {
  const rows = lines
    .map(
      (l) =>
        `<tr><td>${esc(l.date)}</td><td>${esc(l.sourceLabel)}<div class="sm">${esc(l.patientName)} · ${esc(l.lineLabel)}</div></td><td>${esc(COMMISSION_CATEGORY_LABEL[l.category])}</td><td class="r">${esc(l.ruleType === 'percent' ? `${l.ruleValue}%` : l.ruleType ? formatRs(l.ruleValue ?? 0) : '')}</td><td class="r">${formatRs(l.amount)}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.voucher)}</title>
<style>
  @page { size: A5; margin: 10mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { background: #fff; color: #000; margin: 0; }
  body { font: 11px/1.4 Arial, sans-serif; }
  h1 { font-size: 16px; margin: 0; } .t { font-weight: 700; font-size: 13px; margin-top: 2mm; letter-spacing: 1px; }
  table { width: 100%; border-collapse: collapse; } th, td { padding: 1mm; border-bottom: 1px solid #ccc; text-align: left; vertical-align: top; }
  th { font-size: 10px; text-transform: uppercase; } .r { text-align: right; white-space: nowrap; } .sm { font-size: 9px; color: #333; }
  .tot td { font-weight: 700; font-size: 13px; border-bottom: 2px solid #000; }
</style></head><body>
  <div style="text-align:center">${business.logo ? `<img src="${esc(business.logo)}" alt="" style="max-height:14mm;max-width:70%;filter:grayscale(1) contrast(1.4);margin-bottom:1mm"><br>` : ''}<h1>${esc(business.name)}</h1><div class="sm">${esc(business.address)} ${esc(business.phone)}</div><div class="t">DOCTOR PAYOUT · ${esc(p.voucher)}</div></div>
  <br>
  <table>
    <tr><td>Doctor</td><td><b>${esc(p.doctorName)}</b></td><td>Date</td><td>${esc(formatPkDateTime(p.createdAt))}</td></tr>
    <tr><td>Paid by</td><td>${esc(PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method)}${p.reference ? ` · ${esc(p.reference)}` : ''}</td><td>Lines</td><td>${p.lineCount ?? lines.length}</td></tr>
  </table>
  <br>
  <table><thead><tr><th>Date</th><th>Bill</th><th>Category</th><th class="r">Rate</th><th class="r">Share</th></tr></thead>
  <tbody>${rows}<tr class="tot"><td colspan="4">Total paid</td><td class="r">${formatRs(p.amount)}</td></tr></tbody></table>
  ${p.note ? `<p class="sm">Note: ${esc(p.note)}</p>` : ''}
  <br><br><table><tr><td style="border:0">Paid by ${esc(p.byName)} ____________</td><td class="r" style="border:0">Received by doctor ____________</td></tr></table>
</body></html>`;
}
