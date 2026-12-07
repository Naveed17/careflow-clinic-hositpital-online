'use client';

import type { BusinessSettingsView } from '@/lib/client-types';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import { DISCHARGE_TYPE_LABEL, type DischargeType } from '@/lib/ipd';
import type { AdmissionDetailView } from './types';
import { printBrand } from '@/lib/printBrand';

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
const nl2br = (s?: string) => esc(s).replace(/\n/g, '<br>');
const row = (l: string, v: string, b = false) => `<tr${b ? ' class="b"' : ''}><td>${esc(l)}</td><td class="r">${esc(v)}</td></tr>`;

function thermal(business: BusinessSettingsView, title: string, body: string): string {
  const w = business.settings.printerWidth === '58mm' ? 58 : 80;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
  @page { size: ${w}mm auto; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: economy; print-color-adjust: economy; }
  html, body { background: #fff; color: #000; margin: 0; }
  body { width: ${w}mm; padding: 3mm ${w === 58 ? 2 : 4}mm; font: ${w === 58 ? 10 : 11}px/1.35 Arial, sans-serif; }
  .c { text-align: center; } h1 { font-size: 14px; margin: 0; } .t { font-weight: 700; font-size: 13px; letter-spacing: 1px; }
  .big { font-size: 26px; font-weight: 900; } .rule { border-top: 1px dashed #000; margin: 2mm 0; }
  table { width: 100%; border-collapse: collapse; } td { padding: 0.4mm 0; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; padding-left: 2mm; } .b td { font-weight: 700; } .sm { font-size: 9px; }
  .logo { max-height: 14mm; max-width: 70%; filter: grayscale(1) contrast(1.4); margin-bottom: 1mm; }
  </style></head><body>
  <div class="c">${business.logo ? `<img class="logo" src="${esc(business.logo)}" alt=""><br>` : ''}<h1>${esc(business.name)}</h1>${business.address ? `<div class="sm">${esc(business.address)}</div>` : ''}${business.phone ? `<div class="sm">Tel: ${esc(business.phone)}</div>` : ''}</div>
  <div class="rule"></div>${body}
  <div class="rule"></div><div class="c sm">Powered by Carefellow</div></body></html>`;
}

function patientRows(d: AdmissionDetailView) {
  const a = d.admission;
  const p = a.patientSnapshot;
  const stay = a.stays.at(-1);
  const doc = d.doctors.find((x) => x._id === a.doctorId);
  return [
    row(a.admissionNumber ? 'Admission #' : 'ER #', d.number, true),
    ...(d.erNumber && a.admissionNumber ? [row('Via', d.erNumber)] : []),
    row('MR #', String(p.mrNumber)),
    row('Patient', p.name, true),
    ...(p.guardian ? [row('', p.guardian)] : []),
    ...(p.age || p.gender ? [row('Age / Sex', [p.age, p.gender?.[0]?.toUpperCase()].filter(Boolean).join(' / '))] : []),
    ...(stay ? [row('Bed', `${stay.wardName} · ${stay.bedName}`)] : []),
    ...(doc ? [row('Doctor', doc.name)] : []),
    row('Admitted', formatPkDateTime(a.admittedAt)),
    ...(a.payer.type === 'govt_card' ? [row('Payer', `${a.payer.scheme} (patient pays 0)`)] : []),
  ].join('');
}

/** Admission slip (thermal). */
export function admissionSlipHtml(d: AdmissionDetailView, business: BusinessSettingsView): string {
  const adv = d.admission.payments.filter((p) => p.kind === 'advance').reduce((s, p) => s + p.amount, 0);
  return thermal(
    business,
    `Admission ${d.number}`,
    `<div class="c t">${d.admission.kind === 'er' && !d.admission.admissionNumber ? 'EMERGENCY REGISTRATION' : 'ADMISSION SLIP'}</div><div class="c big">${esc(d.number)}</div><div class="rule"></div>
    <table>${patientRows(d)}${adv ? row('Advance paid', formatRs(adv), true) : ''}</table>
    ${d.admission.attendant?.name ? `<div class="sm">Attendant: ${esc([d.admission.attendant.name, d.admission.attendant.relation, d.admission.attendant.phone].filter(Boolean).join(' · '))}</div>` : ''}
    ${business.settings.consentText ? `<div class="rule"></div><div dir="rtl" style="font-size:11px;line-height:1.9">${esc(business.settings.consentText)}</div><table class="sm" style="margin-top:2mm"><tr><td style="border:1px solid #000;height:12mm;width:50%">Signature</td><td style="border:1px solid #000;width:50%">Thumb</td></tr></table>` : ''}`,
  );
}

/** Payment receipt for one advance / deposit / final / return (thermal). */
export function paymentReceiptHtml(d: AdmissionDetailView, paymentId: string, business: BusinessSettingsView): string {
  const p = d.admission.payments.find((x) => x._id === paymentId);
  if (!p) return '';
  const label = { advance: 'Advance', deposit: 'Deposit', final: 'Final payment', returned: 'Money returned' }[p.kind];
  return thermal(
    business,
    `Receipt ${p.receiptNumber ?? ''}`,
    `<div class="c t">${p.kind === 'returned' ? 'REFUND VOUCHER' : 'PAYMENT RECEIPT'}</div><div class="c sm">Receipt #${p.receiptNumber ?? ''}</div><div class="rule"></div>
    <table>${row(d.admission.admissionNumber ? 'Admission #' : 'ER #', d.number, true)}${row('Patient', d.admission.patientSnapshot.name)}${row('MR #', String(d.admission.patientSnapshot.mrNumber))}</table><div class="rule"></div>
    <table>${row(label, formatRs(p.amount), true)}${row('Method', PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method)}${row('Date', formatPkDateTime(p.at))}${row('Received by', p.byName ?? '')}${p.note ? row('Note', p.note) : ''}</table><div class="rule"></div>
    <table>${row('Bill so far', formatRs(d.bill.net))}${row('Paid so far', formatRs(d.bill.paid))}${row(d.bill.balance < 0 ? 'Refund due' : 'Balance', formatRs(Math.abs(d.bill.balance)), true)}</table>`,
  );
}

/** Gate pass (thermal, numbered) — optional (setting). */
export function gatePassHtml(d: AdmissionDetailView, business: BusinessSettingsView): string {
  const dc = d.admission.discharge;
  return thermal(
    business,
    `Gate pass ${dc?.gatePassNumber ?? ''}`,
    `<div class="c t">GATE PASS</div><div class="c big">#${dc?.gatePassNumber ?? ''}</div><div class="rule"></div>
    <table>${row('Patient', d.admission.patientSnapshot.name, true)}${row('MR #', String(d.admission.patientSnapshot.mrNumber))}${row('Admission', d.number)}${row('Discharged', dc?.at ? formatPkDateTime(dc.at) : '')}${row('Bill', d.bill.balance <= 0 ? 'CLEARED' : `Rs. ${d.bill.balance} on khata`, true)}</table>
    <br><table class="sm"><tr><td>Counter ________</td><td class="r">Guard ________</td></tr></table>`,
  );
}

export function a4(business: BusinessSettingsView, title: string, body: string): string {
  const c = printBrand(business);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
  @page { size: A4; margin: 14mm 14mm 16mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { background: #fff; color: #000; margin: 0; font: 12px/1.45 Arial, sans-serif; }
  .head { display: flex; gap: 12px; align-items: center; border-bottom: 3px solid ${c.primary}; padding-bottom: 8px; }
  .head img { height: 56px; } .head h1 { margin: 0; font-size: 20px; color: ${c.secondary}; } .sub { font-size: 11px; }
  .title { text-align: center; font-weight: 700; font-size: 15px; letter-spacing: 1px; margin: 10px 0 8px; text-transform: uppercase; color: ${c.primary}; }
  .pt { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 24px; border: 1px solid ${c.primarySoft}; background: ${c.primaryLight}; border-radius: 6px; padding: 8px 10px; margin-bottom: 12px; }
  .pt b { display: inline-block; min-width: 100px; }
  table.t { width: 100%; border-collapse: collapse; } table.t th { text-align: left; border-bottom: 2px solid ${c.primary}; color: ${c.secondary}; padding: 5px 6px; font-size: 11px; text-transform: uppercase; }
  table.t td { border-bottom: 1px solid #ccc; padding: 4px 6px; } td.r, th.r { text-align: right; white-space: nowrap; }
  .tot td { font-weight: 700; border-bottom: none; } .grand td { font-size: 14px; font-weight: 900; border-top: 1.5px solid #000; }
  h3 { font-size: 13px; margin: 14px 0 4px; text-transform: uppercase; color: ${c.primary}; }
  .sign { display: flex; justify-content: space-between; margin-top: 50px; font-size: 11px; } .sign div { border-top: 1px solid #000; padding-top: 4px; min-width: 180px; text-align: center; }
  </style></head><body>
  <div class="head">${business.logo ? `<img src="${esc(business.logo)}" alt="">` : ''}<div><h1>${esc(business.name)}</h1><div class="sub">${esc([business.address, business.phone && `Tel: ${business.phone}`].filter(Boolean).join(' · '))}</div></div></div>
  ${body}</body></html>`;
}

export function patientBlock(d: AdmissionDetailView) {
  const a = d.admission;
  const p = a.patientSnapshot;
  const doc = d.doctors.find((x) => x._id === a.doctorId);
  const dc = a.discharge;
  return `<div class="pt">
    <div><b>Patient</b> ${esc(p.name)} ${esc(p.guardian ?? '')}</div><div><b>${a.admissionNumber ? 'Admission #' : 'ER #'}</b> ${esc(d.number)}${d.erNumber && a.admissionNumber ? ` (via ${esc(d.erNumber)})` : ''}</div>
    <div><b>MR #</b> ${p.mrNumber}</div><div><b>Age / Sex</b> ${esc([p.age, p.gender].filter(Boolean).join(' / ') || '—')}</div>
    <div><b>Doctor</b> ${esc(doc?.name ?? '—')}</div><div><b>Payer</b> ${a.payer.type === 'govt_card' ? esc(`${a.payer.scheme} · CNIC ${a.payer.cnic ?? ''}`) : 'Cash'}</div>
    <div><b>Admitted</b> ${formatPkDateTime(a.admittedAt)}</div><div><b>Discharged</b> ${dc?.at ? formatPkDateTime(dc.at) : '— (running bill)'}</div>
    ${dc?.type ? `<div><b>Discharge</b> ${esc(DISCHARGE_TYPE_LABEL[dc.type as DischargeType] ?? dc.type)}${dc.referredTo ? ` → ${esc(dc.referredTo)}` : ''}</div><div><b>Condition</b> ${esc(dc.condition ?? '')}</div>` : ''}
  </div>`;
}

/** Itemised A4 discharge bill (or running bill while admitted). */
export function dischargeBillHtml(d: AdmissionDetailView, business: BusinessSettingsView): string {
  const a = d.admission;
  const b = d.bill;
  const lines = [
    ...(a.package?.packageId ? [`<tr><td><b>Package: ${esc(a.package.name)}</b></td><td>incl. ${a.package.roomDays ?? 0} ward day(s)${b.roomIncluded ? ` (room ${formatRs(b.roomIncluded)})` : ''}</td><td class="r">${formatRs(b.package)}</td></tr>`] : []),
    ...b.roomLines.map((r) => `<tr><td>Room: ${esc(r.label)}</td><td>${r.units} ${r.unitName}${r.units === 1 ? '' : 's'} × ${formatRs(r.rate)}</td><td class="r">${formatRs(r.amount)}</td></tr>`),
    ...a.charges.map((c) => {
      const ref = c.refunds.reduce((s, r) => s + r.amount, 0);
      const net = Math.max(0, c.price - c.discount - ref);
      const notes = [c.date, c.discount ? `disc ${formatRs(c.discount)}` : '', ref ? `refunded ${formatRs(ref)}` : ''].filter(Boolean).join(' · ');
      return c.packageId
        ? `<tr><td>${esc(c.label)}</td><td>in package</td><td class="r">—</td></tr>`
        : `<tr><td>${esc(c.label)}</td><td>${esc(notes)}</td><td class="r">${formatRs(net)}</td></tr>`;
    }),
  ].join('');
  const pays = a.payments
    .map((p) => `<tr><td>${esc({ advance: 'Advance', deposit: 'Deposit', final: 'Final payment', returned: 'Money returned' }[p.kind])} #${p.receiptNumber ?? ''}</td><td>${esc(PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method)} · ${formatPkDateTime(p.at)}</td><td class="r">${p.kind === 'returned' ? '-' : ''}${formatRs(p.amount)}</td></tr>`)
    .join('');
  return a4(
    business,
    `Bill ${d.number}`,
    `<div class="title">${a.status === 'discharged' ? 'Discharge Bill' : 'Running Bill (provisional)'}</div>${patientBlock(d)}
    <table class="t"><thead><tr><th>Item</th><th>Details</th><th class="r">Amount</th></tr></thead><tbody>${lines}
      ${b.roomIncluded ? `<tr><td></td><td>Room days in the package</td><td class="r">-${formatRs(b.roomIncluded)} </td></tr>` : ''}
      <tr class="tot"><td></td><td>Gross</td><td class="r">${formatRs(b.gross)}</td></tr>
      ${b.billDiscount ? `<tr class="tot"><td></td><td>Bill discount${a.discount.reason ? ` (${esc(a.discount.reason)})` : ''}</td><td class="r">-${formatRs(b.billDiscount)}</td></tr>` : ''}
      <tr class="grand"><td></td><td>Net bill</td><td class="r">${formatRs(b.net)}</td></tr>
      ${a.payer.type === 'panel' ? `<tr class="tot"><td></td><td>${esc(a.payer.scheme)} pays${a.payer.memberNo ? ` (${esc(a.payer.memberNo)})` : ''}</td><td class="r">${formatRs(b.schemeDue)}</td></tr><tr class="tot"><td></td><td>Patient co-pay ${a.payer.coPayPercent ?? 0}%</td><td class="r">${formatRs(b.patientShare)}</td></tr>` : ''}
    </tbody></table>
    <h3>Payments</h3><table class="t"><tbody>${pays || '<tr><td colspan="3">None</td></tr>'}
      <tr class="grand"><td></td><td>${a.payer.type === 'govt_card' ? `Owed by ${esc(a.payer.scheme)}` : b.balance < 0 ? 'Refund due' : 'Balance'}</td><td class="r">${formatRs(a.payer.type === 'govt_card' ? b.schemeDue : Math.abs(b.balance))}</td></tr>
    </tbody></table>
    ${a.discharge?.creditAmount ? `<p><b>${formatRs(a.discharge.creditAmount)}</b> put on the patient's khata at discharge.</p>` : ''}
    <div class="sign"><div>Accounts</div><div>Patient / attendant</div></div>`,
  );
}

/** A4 discharge summary (diagnosis, procedures, treatment, condition, advice, follow-up). */
export function dischargeSummaryHtml(d: AdmissionDetailView, business: BusinessSettingsView): string {
  const s = d.admission.discharge?.summary ?? {};
  const doc = d.doctors.find((x) => x._id === d.admission.doctorId);
  const block = (t: string, v?: string) => (v ? `<h3>${t}</h3><div>${nl2br(v)}</div>` : '');
  return a4(
    business,
    `Discharge summary ${d.number}`,
    `<div class="title">Discharge Summary</div>${patientBlock(d)}
    ${block('Presenting complaint', d.admission.complaint)}
    ${block('Diagnosis', s.diagnosis || d.admission.diagnosis)}
    ${block('Procedures', s.procedures || d.procedures.filter((p) => p.status === 'completed').map((p) => `${p.name} (${formatPkDateTime(p.scheduledAt)})`).join('\n'))}
    ${block('Treatment given', s.treatment)}
    ${block('Investigations', d.orders.filter((o) => o.status === 'ready').map((o) => `${o.testName}: ${o.results.filter((r) => r.value).map((r) => `${r.name} ${r.value}${r.flag ? ` (${r.flag})` : ''}`).join(', ') || o.impression || ''}`).join('\n'))}
    ${block('Advice on discharge', s.advice)}
    ${block('Follow-up', s.followUp)}
    <div class="sign"><div>${esc(doc?.name ?? 'Medical Officer')}${doc?.pmdcNumber ? `<br>PMDC ${esc(doc.pmdcNumber)}` : ''}</div><div>Consultant</div></div>`,
  );
}
