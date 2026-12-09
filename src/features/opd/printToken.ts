'use client';

import type { BusinessSettingsView, TokenView } from '@/lib/client-types';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { padToken, TOKEN_TYPE_LABEL } from '@/lib/opd';
import { code39Svg } from '@/lib/barcode';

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

/** Shared look for the receipt and its extra slips: classic till-roll, monospace, dashed rules, dotted leaders. */
function receiptCss(width: number): string {
  const narrow = width === 58;
  return `
  @page { size: ${width}mm auto; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  /* Thermal paper: pure black only (greys print as faded dots) and bold strokes so every line comes out dark. */
  html, body { background: #fff; color: #000; margin: 0; }
  body { width: ${width}mm; padding: 4mm ${narrow ? 2.5 : 4}mm 5mm; font: 700 ${narrow ? 11 : 12.5}px/1.45 'Courier New', Courier, 'Liberation Mono', monospace; -webkit-text-stroke: 0.25px #000; }
  .c { text-align: center; }
  .logo { max-height: 16mm; max-width: 36mm; display: block; margin: 0 auto 1.5mm; filter: grayscale(1) brightness(0.9) contrast(2.2); }
  /* Darken first, then high contrast: white / near-white backgrounds push past white (stay paper-white), the mark goes solid black. */
  h1 { font-size: ${narrow ? 15 : 18}px; margin: 0; letter-spacing: 1px; text-transform: uppercase; font-weight: 700; }
  .sub { font-size: ${narrow ? 10.5 : 12}px; }
  .rule { border-top: 2px dashed #000; margin: 2.2mm 0; }
  .kv { display: grid; grid-template-columns: ${narrow ? 14 : 15}ch minmax(0, 1fr); }
  .kv span { min-width: 0; overflow-wrap: anywhere; }
  .kv span:nth-child(odd)::after { content: ':'; float: right; padding-right: 1ch; }
  .when { margin: 1mm 0; }
  .tok { text-align: center; margin: 1mm 0; }
  .tok small { display: block; letter-spacing: 3px; font-size: ${narrow ? 10.5 : 12}px; }
  /* Token digits: the heaviest fonts every counter PC already has (no download), plus a stroke so thermal paper prints them solid. */
  .tok b { display: block; font-family: 'Arial Black', 'Segoe UI Black', 'Helvetica Neue', Impact, sans-serif; font-weight: 900; font-size: ${narrow ? 40 : 52}px; line-height: 1; letter-spacing: 1px; font-variant-numeric: tabular-nums; -webkit-text-stroke: ${narrow ? 0.8 : 1.2}px #000; margin: 0.5mm 0 1mm; }
  .tok i { font-style: normal; font-size: ${narrow ? 11.5 : 13.5}px; text-transform: uppercase; letter-spacing: 1px; }
  .it { margin: 0.6mm 0; }
  .ld { display: flex; align-items: baseline; }
  .ld .d { flex: 1; border-bottom: 2px dotted #000; margin: 0 1mm; transform: translateY(-3px); }
  .ld.tot { font-size: ${narrow ? 13 : 15}px; font-weight: 900; margin: 0.6mm 0; }
  .note { font-size: ${narrow ? 10.5 : 12}px; }
  .stamp { border: 2px solid #000; text-align: center; font-weight: 700; letter-spacing: 4px; padding: 1mm; margin: 2mm 0; }
  .govt { border: 2px dashed #000; padding: 1mm; text-align: center; font-weight: 700; margin: 1mm 0; }
  .consent { font-family: 'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', serif; font-weight: 700; font-size: ${narrow ? 11 : 12.5}px; line-height: 2; text-align: center; }
  .sig { display: grid; grid-template-columns: 1fr 1fr; gap: 2mm; margin-top: 1.5mm; }
  .sig div { border: 2px solid #000; height: ${narrow ? 16 : 20}mm; position: relative; }
  .sig span { position: absolute; left: 0; right: 0; bottom: 0.8mm; text-align: center; font-size: ${narrow ? 10.5 : 12}px; font-weight: 700; }
  .thanks { text-align: center; font-weight: 700; font-size: ${narrow ? 11.5 : 13}px; letter-spacing: 0.5px; margin: 2.5mm 0 2mm; text-transform: uppercase; }
  .bc { display: block; width: 70%; height: ${narrow ? 10 : 12}mm; margin: 0 auto; }
  .bc svg { display: block; width: 100%; height: 100%; }
  .bcn { text-align: center; letter-spacing: 2px; font-size: ${narrow ? 10.5 : 12}px; margin-top: 0.5mm; }
  .fine { text-align: center; font-size: ${narrow ? 10.5 : 12}px; margin-top: 2mm; }
  .chk { margin: 0.8mm 0; }
  .cut { page-break-before: always; break-before: page; height: 0; }`;
}

const kv = (rows: [string, string | number | undefined | null | false][]) =>
  `<div class="kv">${rows
    .filter(([, v]) => v !== undefined && v !== null && v !== false && v !== '')
    .map(([k, v]) => `<span>${esc(k)}</span><span>${esc(v)}</span>`)
    .join('')}</div>`;
const leader = (label: string, value: string, cls = '') => `<div class="ld${cls ? ` ${cls}` : ''}"><span>${esc(label)}</span><span class="d"></span><span>${esc(value)}</span></div>`;
const pkDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Karachi' })} ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })}`;
};
const brandHead = (business: BusinessSettingsView) => `<div class="c">
    ${business.logo ? `<img class="logo" src="${esc(business.logo)}" alt="">` : ''}
    <h1>${esc(business.name)}</h1>
    ${business.address ? `<div class="sub">${esc(business.address)}</div>` : ''}
    ${business.phone ? `<div class="sub">${esc(business.phone)}</div>` : ''}
    ${business.settings.receiptHeader ? `<div class="sub">${esc(business.settings.receiptHeader)}</div>` : ''}
  </div>`;

/**
 * OPD / test receipt for the thermal printer: a classic till-roll look (logo
 * and hospital name on top, dashed rules, "Label : value" lines, numbered
 * items with dotted leaders, a bold total, thank-you line and a barcode),
 * keeping the old slip's contents: doctor, big token number, Treatment / MR,
 * patient, totals and the Urdu consent with signature + thumb.
 */
export function tokenReceiptHtml(token: TokenView, business: BusinessSettingsView, cashierName: string): string {
  const s = business.settings;
  const width = s.printerWidth === '58mm' ? 58 : 80;
  const t = token.totals;
  const p = token.patientSnapshot;
  const isGovt = token.payer.type === 'govt_card';
  const gender = p.gender ? p.gender[0].toUpperCase() : '';
  const doctorName = token.doctor ? (/^dr\.?\s/i.test(token.doctor.name) ? token.doctor.name : `Dr ${token.doctor.name}`) : '';
  const caption = token.doctor ? doctorName : token.type === 'xray' ? 'X-Ray' : token.type === 'test_only' ? 'Laboratory' : token.departmentName || 'OPD';
  const method = (m: string) => PAYMENT_METHOD_LABEL[m as PaymentMethod] ?? m;

  const items = token.charges
    .map((c, i) => {
      const refunded = c.net - c.refundable;
      return `<div class="it">${i + 1}.${esc(c.label)}
        ${leader('Cost', formatRs(c.price))}
        ${c.discount > 0 ? leader('Discount', `-${formatRs(c.discount)}`) : ''}
        ${refunded > 0 ? leader('Refunded', `-${formatRs(refunded)}`) : ''}</div>`;
    })
    .join('');

  const paid = token.payments.filter((x) => x.method !== 'credit' && x.amount > 0);
  const paidRows =
    paid.length > 1 ? paid.map((x) => leader(`Paid (${method(x.method)})`, formatRs(x.amount))).join('') : leader(paid[0] ? `Paid (${method(paid[0].method)})` : 'Paid', formatRs(t.paidNet));

  // Signature + thumb boxes always print; the Urdu consent line above them only when set in Settings.
  const consent = `<div class="rule"></div>${s.consentText ? `<div class="consent" dir="rtl">${esc(s.consentText)}</div>` : ''}
       <div class="sig"><div><span>Signature</span></div><div><span>Thumb</span></div></div>`;
  const code = `T${token.treatmentNumber}`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>Token ${padToken(token.tokenNumber)}</title>
<style>${receiptCss(width)}</style></head><body>
  ${brandHead(business)}
  <div class="rule"></div>
  <div class="tok">
    <small>TOKEN NO</small>
    <b>${padToken(token.tokenNumber)}</b>
    <i>${esc(caption)}${token.type !== 'regular' && token.type !== 'test_only' && token.type !== 'xray' ? ` · ${esc(TOKEN_TYPE_LABEL[token.type])}` : ''}</i>
  </div>
  <div class="rule"></div>
  ${kv([
    ['Treatment No', token.treatmentNumber],
    ['MR No', p.mrNumber],
    ['Type', TOKEN_TYPE_LABEL[token.type]],
    ['Department', token.doctor ? token.departmentName : null],
    ['Room', token.doctor?.room],
    ['Ordered by', token.orderedBy ? (/^dr\.?\s/i.test(token.orderedBy.name) ? token.orderedBy.name : `Dr ${token.orderedBy.name}`) : null],
  ])}
  <div class="when">${esc(pkDate(token.createdAt))}</div>
  ${kv([
    ['Patient', p.name],
    ['Guardian', p.guardian],
    ['Age / Sex', [p.age, gender].filter(Boolean).join(' / ')],
    ['Phone', p.phone],
    ['CNIC', token.payer.cnic],
    ['Referred by', token.referredBy],
  ])}
  <div class="rule"></div>
  ${items}
  <div class="rule"></div>
  ${
    isGovt
      ? `<div class="govt">${esc(token.payer.scheme || 'Govt card')} · Patient pays Rs. 0</div>${leader('Claim amount', formatRs(t.schemeDue), 'tot')}`
      : `${leader('Sub Total', formatRs(t.billed + t.discount))}
    ${t.discount > 0 ? leader('Discount', `-${formatRs(t.discount)}`) : ''}
    ${t.refunded > 0 ? leader('Refunded', `-${formatRs(t.refunded)}`) : ''}
    ${leader('Total', formatRs(t.patientNet), 'tot')}
    ${paidRows}
    ${t.onCredit > 0 ? leader('On khata (credit)', formatRs(t.onCredit)) : ''}
    ${leader('Balance', formatRs(t.due))}`
  }
  ${token.status === 'cancelled' ? '<div class="stamp">CANCELLED</div>' : ''}
  ${consent}
  <div class="thanks">${esc(s.receiptFooter || 'Thank you · Get well soon!')}</div>
  <div class="bc">${code39Svg(code, 40)}</div>
  <div class="bcn">${esc(code)}</div>
  <div class="fine">${s.showCashierOnReceipt !== false && cashierName ? `Cashier: ${esc(cashierName)}<br>` : ''}Powered by CareFlow</div>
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
  const head = (title: string) => `<div class="cut"></div>
  <div class="c"><h1>${esc(business.name)}</h1><div class="sub" style="letter-spacing:2px;font-weight:700">${title}</div></div>
  <div class="rule"></div>
  ${kv([
    ['Token', padToken(token.tokenNumber)],
    ['MR No', p.mrNumber],
    ['Patient', p.name],
    ['Age / Sex', ageSex],
    ['Doctor', token.doctor?.name],
  ])}
  <div class="rule"></div>`;
  // Lines fully refunded are not sent to the lab / pharmacy.
  const live = token.charges.filter((c) => c.refundable > 0 || c.net === 0);
  let out = '';
  const tests = live.filter((c) => c.kind === 'service');
  if (s.enableTestSlip && tests.length) {
    out += `${head('TEST SLIP · LAB')}${tests.map((c, i) => `<div class="chk">[ ] ${i + 1}.${esc(c.label)}</div>`).join('')}<div class="rule"></div>
    <div class="note">${esc(pkDate(token.createdAt))}<br>Sample taken by: ______________</div>`;
  }
  const meds = live.filter((c) => c.kind === 'pharmacy');
  if (s.enableMedicineReceipt && meds.length) {
    out += `${head('MEDICINE RECEIPT')}${meds.map((c, i) => `<div class="it">${i + 1}.${esc(c.label)}${leader('Cost', formatRs(c.refundable))}</div>`).join('')}<div class="rule"></div>
    <div class="note">${esc(pkDate(token.createdAt))}<br>Give medicines against this slip</div>`;
  }
  return out;
}
