'use client';

import type { BusinessSettingsView } from '@/lib/client-types';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import type { PayrollView } from './types';

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Salary slip (A5, handover 6.13 / 6.18). */
export function salarySlipHtml(p: PayrollView, business: BusinessSettingsView): string {
  const row = (l: string, v: string, b = false) => `<tr${b ? ' class="b"' : ''}><td>${esc(l)}</td><td class="r">${esc(v)}</td></tr>`;
  const monthName = new Date(`${p.month}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return `<!doctype html><html><head><meta charset="utf-8"><title>Salary slip ${esc(p.staffName)} ${esc(p.month)}</title>
<style>
  @page { size: A5; margin: 12mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { background: #fff; color: #000; margin: 0; }
  body { font: 12px/1.45 Arial, sans-serif; }
  h1 { font-size: 17px; margin: 0; } .t { font-weight: 700; letter-spacing: 1px; margin-top: 2mm; }
  table { width: 100%; border-collapse: collapse; } td { padding: 1.2mm 0; border-bottom: 1px solid #ddd; }
  .r { text-align: right; } .b td { font-weight: 700; font-size: 14px; border-bottom: 2px solid #000; } .sm { font-size: 10px; color: #333; }
  h3 { font-size: 12px; margin: 4mm 0 1mm; text-transform: uppercase; }
</style></head><body>
  <div style="text-align:center">${business.logo ? `<img src="${esc(business.logo)}" alt="" style="max-height:14mm;max-width:70%;filter:grayscale(1) contrast(1.4);margin-bottom:1mm"><br>` : ''}<h1>${esc(business.name)}</h1><div class="sm">${esc(business.address)} ${esc(business.phone)}</div><div class="t">SALARY SLIP · ${esc(monthName.toUpperCase())}</div></div>
  <h3>Employee</h3>
  <table>${row('Name', p.staffName ?? '')}${row('Designation', p.designation ?? '—')}${row('Days in month', String(p.daysInMonth))}
  ${row('Present', String(p.present))}${row('Absent / half days', `${p.absent} / ${p.halfDays}`)}${row('Leave (paid / unpaid)', `${p.leaveDays - p.unpaidLeaveDays} / ${p.unpaidLeaveDays}`)}${p.lateCount ? row('Late days', `${p.lateCount}${p.lateDays ? ` (cost ${p.lateDays} day)` : ''}`) : ''}</table>
  <h3>Earnings</h3>
  <table>${row('Basic salary', formatRs(p.baseSalary))}${p.allowance ? row('Allowance', formatRs(p.allowance)) : ''}${p.bonus ? row('Bonus', formatRs(p.bonus)) : ''}${p.overtimePay ? row(`Overtime (${Math.round((p.overtimeMinutes ?? 0) / 6) / 10} h)`, formatRs(p.overtimePay)) : ''}</table>
  <h3>Deductions</h3>
  <table>${row(`Unpaid days (${p.unpaidDays})`, `-${formatRs(p.absentDeduction)}`)}${p.otherDeduction ? row('Other', `-${formatRs(p.otherDeduction)}`) : ''}${p.advanceDeduction ? row('Advance recovered', `-${formatRs(p.advanceDeduction)}`) : ''}
  ${row('Net salary', formatRs(p.net), true)}</table>
  <p class="sm">${p.status === 'paid' ? `Paid ${esc(formatPkDateTime(p.paidAt ?? new Date()))} by ${esc(PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method)} · ${esc(p.paidByName)}` : 'DRAFT · not paid yet'}${p.note ? ` · ${esc(p.note)}` : ''}</p>
  <br><br><table><tr><td style="border:0">Employer ____________</td><td class="r" style="border:0">Received ____________</td></tr></table>
</body></html>`;
}
