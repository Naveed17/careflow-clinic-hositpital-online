'use client';

import type { BusinessSettingsView } from '@/lib/client-types';
import { formatPkDateTime } from '@/lib/tz';
import { padToken } from '@/lib/opd';
import type { ConsultView, RxForm } from './types';
import { printBrand } from '@/lib/printBrand';

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
const nl2br = (s?: string) => esc(s).replace(/\n/g, '<br>');

/** A5 prescription with English + Urdu medicine lines (handover 6.18). */
export function prescriptionHtml(c: ConsultView, rx: RxForm, business: BusinessSettingsView, testNames: string[]): string {
  const t = c.token;
  const d = c.doctor;
  const v = rx.vitals;
  const br = printBrand(business);
  // Operations advised on this visit (requested or already scheduled).
  const surgery = (c.otCases ?? [])
    .filter((o) => o.request?.sourceTokenId === t._id)
    .map((o) => `${o.name}${o.status === 'booked' && o.scheduledAt ? ` (scheduled ${formatPkDateTime(o.scheduledAt)})` : o.request?.preferredDate ? ` (around ${o.request.preferredDate})` : ''}`);
  const vitals = [
    v.bp && `BP ${v.bp}`,
    v.pulse && `Pulse ${v.pulse}`,
    v.temp && `Temp ${v.temp}°F`,
    v.spo2 && `SpO₂ ${v.spo2}%`,
    v.weight && `Wt ${v.weight} kg`,
    v.height && `Ht ${v.height} cm`,
    v.sugar && `Sugar ${v.sugar}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const meds = rx.medicines
    .filter((m) => m.name.trim())
    .map(
      (m, i) => `<li>
        <div class="mn">${i + 1}. ${esc(m.name)}</div>
        <div class="md">${esc([m.dosage, m.instructions, m.duration].filter(Boolean).join(' · '))}</div>
        ${m.urdu ? `<div class="ur" dir="rtl">${esc(m.urdu)}</div>` : ''}
      </li>`,
    )
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>Prescription ${esc(t.patientSnapshot.name)}</title>
<style>
  @page { size: A5; margin: 10mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { background: #fff; color: #000; margin: 0; font: 11px/1.45 Arial, sans-serif; }
  .head { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ${br.primary}; padding-bottom: 6px; gap: 10px; }
  .head .brand { display: flex; align-items: center; gap: 8px; }
  .head img { height: 44px; }
  .head h1 { margin: 0; font-size: 16px; color: ${br.secondary}; }
  .head .doc b { color: ${br.primary}; }
  .head .doc { text-align: right; }
  .head .doc b { font-size: 14px; }
  .pt { display: flex; flex-wrap: wrap; gap: 4px 16px; border-bottom: 1px solid #000; padding: 6px 0; }
  .body { display: grid; grid-template-columns: 34% 1fr; gap: 12px; margin-top: 8px; min-height: 120mm; }
  .left { border-right: 1px solid #999; padding-right: 10px; }
  h3 { font-size: 11px; text-transform: uppercase; margin: 8px 0 2px; color: ${br.primary}; }
  .rx { font-size: 22px; font-weight: 700; font-family: Georgia, serif; color: ${br.primary}; }
  ol { list-style: none; padding: 0; margin: 4px 0; }
  li { margin-bottom: 8px; }
  .mn { font-weight: 700; font-size: 12px; }
  .ur { font-family: 'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Urdu Typesetting', serif; font-size: 13px; line-height: 2; }
  .foot { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 10px; border-top: 1px solid #000; padding-top: 6px; }
  .sig { text-align: center; min-width: 140px; }
  .sig img { max-height: 36px; display: block; margin: 0 auto 2px; }
  .sig div { border-top: 1px solid #000; padding-top: 2px; }
</style></head><body>
  <div class="head">
    <div class="brand">${br.logo ? `<img src="${esc(br.logo)}" alt="">` : ''}<div>
      <h1>${esc(business.name)}</h1>
      <div>${esc([business.address, business.phone && `Tel: ${business.phone}`].filter(Boolean).join(' · '))}</div>
      ${business.settings.prescriptionHeader ? `<div>${esc(business.settings.prescriptionHeader)}</div>` : ''}
    </div></div>
    <div class="doc">
      <b>${esc(d?.name ?? '')}</b><br>
      ${esc([d?.qualification, d?.specialization].filter(Boolean).join(' · '))}
      ${d?.pmdcNumber ? `<br>PMDC: ${esc(d.pmdcNumber)}` : ''}
    </div>
  </div>
  <div class="pt">
    <span><b>${esc(t.patientSnapshot.name)}</b>${t.patientSnapshot.guardian ? ` ${esc(t.patientSnapshot.guardian)}` : ''}</span>
    <span>${esc([t.patientSnapshot.age, t.patientSnapshot.gender].filter(Boolean).join(' / '))}</span>
    <span>MR ${t.patientSnapshot.mrNumber}</span>
    <span>Token #${padToken(t.tokenNumber)}</span>
    <span>${esc(formatPkDateTime(new Date()))}</span>
  </div>
  ${vitals ? `<div style="padding:4px 0;border-bottom:1px solid #ccc">${esc(vitals)}</div>` : ''}
  <div class="body">
    <div class="left">
      ${rx.complaint ? `<h3>Complaint</h3><div>${nl2br(rx.complaint)}</div>` : ''}
      ${rx.diagnosis ? `<h3>Diagnosis</h3><div>${nl2br(rx.diagnosis)}</div>` : ''}
      ${testNames.length ? `<h3>Investigations</h3><div>${testNames.map(esc).join('<br>')}</div>` : ''}
      ${c.patient?.medical?.allergies ? `<h3>Allergies</h3><div>${esc(c.patient.medical.allergies)}</div>` : ''}
    </div>
    <div>
      <div class="rx">℞</div>
      <ol>${meds}</ol>
      ${rx.advice ? `<h3>Advice</h3><div>${nl2br(rx.advice)}</div>` : ''}
      ${rx.referral ? `<h3>Referred to</h3><div>${esc(rx.referral)}</div>` : ''}
      ${surgery.length ? `<h3>Advised procedure</h3><div>${surgery.map(esc).join('<br>')}</div>` : ''}
    </div>
  </div>
  <div class="foot">
    <div>${rx.followUpDate ? `<b>Follow-up:</b> ${esc(new Date(`${rx.followUpDate}T12:00:00+05:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}` : ''}</div>
    <div class="sig">${d?.signatureUrl ? `<img src="${esc(d.signatureUrl)}" alt="">` : '<br>'}<div>${esc(d?.name ?? 'Signature')}</div></div>
  </div>
</body></html>`;
}
