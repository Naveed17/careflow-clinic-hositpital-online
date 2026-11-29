'use client';

import type { BusinessSettingsView, TokenView } from '@/lib/client-types';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import { padToken, TOKEN_TYPE_LABEL } from '@/lib/opd';

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * Prints through a hidden iframe (LocalPro's method) so no new tab opens.
 * Print CSS forces white paper and black ink (handover 6.18).
 */
export function printHtml(html: string): void {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();
  const go = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 2000);
  };
  // Wait for the logo before printing.
  const img = doc.querySelector('img');
  if (img && !img.complete) {
    img.onload = go;
    img.onerror = go;
  } else {
    setTimeout(go, 50);
  }
}

export function tokenReceiptHtml(token: TokenView, business: BusinessSettingsView, cashierName: string): string {
  const s = business.settings;
  const width = s.printerWidth === '58mm' ? 58 : 80;
  const t = token.totals;
  const isGovt = token.payer.type === 'govt_card';
  const row = (label: string, value: string, bold = false) =>
    `<tr${bold ? ' class="b"' : ''}><td>${esc(label)}</td><td class="r">${esc(value)}</td></tr>`;

  const lines = token.charges
    .map((c) => {
      const refunded = c.net - c.refundable;
      return `<tr><td>${esc(c.label)}${c.discount > 0 ? `<br><small>Disc ${esc(formatRs(c.discount))}</small>` : ''}${refunded > 0 ? `<br><small>Refunded ${esc(formatRs(refunded))}</small>` : ''}</td><td class="r">${esc(formatRs(c.net))}</td></tr>`;
    })
    .join('');

  const paid = token.payments
    .filter((p) => p.method !== 'credit' && p.amount > 0)
    .map((p) => row(`Paid (${PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method})`, formatRs(p.amount)))
    .join('');

  const consent = s.consentText
    ? `<div class="consent" dir="rtl">${esc(s.consentText)}</div>
       <table class="sig"><tr><td>Signature<br><br></td><td>Thumb</td></tr></table>`
    : '';

  return `<!doctype html><html><head><meta charset="utf-8"><title>Token ${padToken(token.tokenNumber)}</title>
<style>
  @page { size: ${width}mm auto; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: economy; print-color-adjust: economy; }
  html, body { background: #fff; color: #000; margin: 0; }
  body { width: ${width}mm; padding: 3mm ${width === 58 ? 2 : 4}mm; font: ${width === 58 ? 10 : 11}px/1.35 Arial, sans-serif; }
  .c { text-align: center; }
  .logo { max-height: 14mm; max-width: 40mm; display: block; margin: 0 auto 1mm; }
  h1 { font-size: ${width === 58 ? 13 : 15}px; margin: 0; }
  .sub { font-size: 9px; }
  .rule { border-top: 1px dashed #000; margin: 2mm 0; }
  .title { font-weight: 700; letter-spacing: 1px; }
  .num { font-size: ${width === 58 ? 34 : 42}px; font-weight: 900; line-height: 1; margin: 1mm 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 0.4mm 0; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; padding-left: 2mm; }
  .b td { font-weight: 700; }
  small { font-size: 8.5px; }
  .govt { border: 1px solid #000; padding: 1mm; text-align: center; font-weight: 700; margin: 1mm 0; }
  .consent { font-family: 'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', serif; font-size: 11px; line-height: 1.9; margin-top: 1mm; }
  .cut { page-break-before: always; break-before: page; height: 0; }
  .sig td { border: 1px solid #000; width: 50%; height: 12mm; font-size: 8px; padding: 1mm; }
</style></head><body>
  <div class="c">
    ${business.logo ? `<img class="logo" src="${esc(business.logo)}" alt="">` : ''}
    <h1>${esc(business.name)}</h1>
    ${business.address ? `<div class="sub">${esc(business.address)}</div>` : ''}
    ${business.phone ? `<div class="sub">Tel: ${esc(business.phone)}</div>` : ''}
    ${s.receiptHeader ? `<div class="sub">${esc(s.receiptHeader)}</div>` : ''}
  </div>
  <div class="rule"></div>
  <div class="c">
    <div class="title">OPD TOKEN${token.type !== 'regular' ? ` · ${esc(TOKEN_TYPE_LABEL[token.type].toUpperCase())}` : ''}</div>
    <div class="num">${padToken(token.tokenNumber)}</div>
    ${token.doctor?.room ? `<div>${esc(token.doctor.room)}</div>` : ''}
  </div>
  <div class="rule"></div>
  <table>
    ${row('MR #', String(token.patientSnapshot.mrNumber))}
    ${row('Treatment #', String(token.treatmentNumber))}
    ${row('Patient', token.patientSnapshot.name, true)}
    ${token.patientSnapshot.guardian ? row('', token.patientSnapshot.guardian) : ''}
    ${token.patientSnapshot.age || token.patientSnapshot.gender ? row('Age / Sex', [token.patientSnapshot.age, token.patientSnapshot.gender?.[0]?.toUpperCase()].filter(Boolean).join(' / ')) : ''}
    ${token.doctor ? row('Doctor', token.doctor.name) : ''}
    ${token.departmentName ? row('Department', token.departmentName) : ''}
    ${token.referredBy ? row('Referred by', token.referredBy) : ''}
  </table>
  <div class="rule"></div>
  <table>${lines}</table>
  <div class="rule"></div>
  ${
    isGovt
      ? `<div class="govt">${esc(token.payer.scheme || 'Govt card')}: Patient pays Rs. 0</div>${row('Claim amount', formatRs(t.schemeDue))}`
      : `<table>
    ${t.discount > 0 ? row('Discount', formatRs(t.discount)) : ''}
    ${row('Total', formatRs(t.patientNet), true)}
    ${paid}
    ${t.onCredit > 0 ? row('On khata (credit)', formatRs(t.onCredit)) : ''}
    ${t.due > 0 ? row('Due', formatRs(t.due), true) : ''}
  </table>`
  }
  ${token.status === 'cancelled' ? '<div class="govt">CANCELLED</div>' : ''}
  <div class="rule"></div>
  <table>
    ${row('Date', formatPkDateTime(token.createdAt))}
    ${s.showCashierOnReceipt !== false ? row('Cashier', cashierName) : ''}
  </table>
  ${consent}
  <div class="rule"></div>
  <div class="c sub">${esc(s.receiptFooter || 'Please wait for your token number to be called.')}</div>
  <div class="c sub" style="margin-top:1mm">Powered by Carefellow</div>
  ${extraSlips(token, business)}
</body></html>`;
}

/**
 * Extra slips on the same print, each after a cut (settings: test slip for the
 * lab, medicine receipt for the pharmacy counter). Handover 6.2 / 6.18.
 */
function extraSlips(token: TokenView, business: BusinessSettingsView): string {
  if (token.status === 'cancelled') return '';
  const s = business.settings;
  const p = token.patientSnapshot;
  const ageSex = [p.age, p.gender?.[0]?.toUpperCase()].filter(Boolean).join(' / ');
  const head = (title: string) => `<div class="cut"></div><div class="c"><h1>${esc(business.name)}</h1><div class="title">${title}</div></div><div class="rule"></div>
  <table><tr><td>Token</td><td class="r"><b>${padToken(token.tokenNumber)}</b></td></tr><tr><td>MR #</td><td class="r">${p.mrNumber}</td></tr>
  <tr class="b"><td>Patient</td><td class="r">${esc(p.name)}</td></tr>
  ${ageSex ? `<tr><td>Age / Sex</td><td class="r">${esc(ageSex)}</td></tr>` : ''}
  ${token.doctor ? `<tr><td>Doctor</td><td class="r">${esc(token.doctor.name)}</td></tr>` : ''}</table><div class="rule"></div>`;
  // Lines fully refunded are not sent to the lab / pharmacy.
  const live = token.charges.filter((c) => c.refundable > 0 || c.net === 0);
  let out = '';
  const tests = live.filter((c) => c.kind === 'service');
  if (s.enableTestSlip && tests.length) {
    out += `${head('TEST SLIP · LAB')}<table>${tests.map((c) => `<tr><td>&#9744; ${esc(c.label)}</td></tr>`).join('')}</table><div class="rule"></div>
    <div class="sub">${esc(formatPkDateTime(token.createdAt))} · Sample taken by ________</div>`;
  }
  const meds = live.filter((c) => c.kind === 'pharmacy');
  if (s.enableMedicineReceipt && meds.length) {
    out += `${head('MEDICINE RECEIPT')}<table>${meds.map((c) => `<tr><td>${esc(c.label)}</td><td class="r">${esc(formatRs(c.refundable))}</td></tr>`).join('')}</table><div class="rule"></div>
    <div class="sub">${esc(formatPkDateTime(token.createdAt))} · Give medicines against this slip</div>`;
  }
  return out;
}
