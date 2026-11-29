'use client';

import type { BusinessSettingsView } from '@/lib/client-types';
import { formatPkDateTime } from '@/lib/tz';
import { a4, esc, patientBlock } from '@/features/ipd/prints';
import type { AdmissionDetailView } from '@/features/ipd/types';
import type { DischargeMedicineView } from './types';

/**
 * Urdu on A4. No font is bundled (slow internet); Windows ships "Urdu
 * Typesetting", and Jameel Noori / Noto Nastaliq are used when installed.
 */
const URDU = `font-family: 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', 'Urdu Typesetting', 'Nafees Nastaleeq', serif; direction: rtl; text-align: right; line-height: 2.1; font-size: 15px;`;
const extraCss = `<style>.ur { ${URDU} } table.t td.ur { font-size: 14px; } .box { border: 1px solid #000; padding: 8px 10px; margin-top: 10px; }
.consent p { margin: 6px 0; } .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 28px 40px; margin-top: 34px; font-size: 11px; } .sigs div { border-top: 1px solid #000; padding-top: 4px; }</style>`;
const nl2br = (s?: string) => esc(s).replace(/\n/g, '<br>');

const GENERAL_URDU = `میں اپنے مریض کو اس ہسپتال میں داخل کروانے اور ڈاکٹر صاحبان کی ضرورت کے مطابق معائنہ، ٹیسٹ اور علاج کی اجازت دیتا / دیتی ہوں۔ مجھے بیماری، علاج اور اس کے ممکنہ خطرات کے بارے میں میری زبان میں بتا دیا گیا ہے۔ میں ہسپتال کے قواعد اور بل کی ادائیگی کی ذمہ داری قبول کرتا / کرتی ہوں۔`;
const GENERAL_EN =
  'I agree to the admission of the patient named above and to the examinations, tests and treatment the doctors find necessary. The illness, the treatment and its usual risks have been explained to me in a language I understand. I accept the hospital rules and responsibility for the bill.';
const HIGH_RISK_URDU = `مجھے بتا دیا گیا ہے کہ مریض کی حالت تشویشناک / نازک ہے اور علاج یا آپریشن کے باوجود حالت بگڑ سکتی ہے، معذوری یا جان جانے کا خطرہ بھی ہے۔ میں یہ تمام خطرات سمجھ کر اپنی مرضی سے علاج / آپریشن کی اجازت دیتا / دیتی ہوں اور کسی نقصان کی صورت میں ہسپتال یا ڈاکٹر کو ذمہ دار نہیں ٹھہراؤں گا / گی۔`;
const HIGH_RISK_EN =
  'I have been told that the patient’s condition is serious and may get worse despite treatment or surgery, with a risk of disability or death. Understanding these risks, I give my free consent for the treatment / procedure described below.';

function signatures(doctor?: string) {
  return `<div class="sigs"><div>Patient / attendant signature or thumb<br>Name, relation, CNIC</div><div>Witness (name, signature)</div><div>${esc(doctor ?? 'Doctor')} (signature)</div><div>Date / time: ${esc(formatPkDateTime(new Date()))}</div></div>`;
}

/** Admission consent, general or high-risk, English + Urdu (phase 7). */
export function consentHtml(d: AdmissionDetailView, business: BusinessSettingsView, kind: 'general' | 'high_risk', procedure = ''): string {
  const doc = d.doctors.find((x) => x._id === d.admission.doctorId);
  const att = d.admission.attendant;
  return a4(
    business,
    `Consent ${d.number}`,
    `${extraCss}<div class="title">${kind === 'general' ? 'Consent for admission and treatment' : 'High-risk consent'}</div>${patientBlock(d)}
    <div class="consent">
      ${kind === 'high_risk' ? `<p><b>Procedure / treatment:</b> ${esc(procedure) || '______________________________________________'}</p><p><b>Diagnosis:</b> ${esc(d.admission.diagnosis) || '______________________________'}</p>` : ''}
      <p>${kind === 'general' ? GENERAL_EN : HIGH_RISK_EN}</p>
      <p class="ur">${kind === 'general' ? GENERAL_URDU : HIGH_RISK_URDU}</p>
      ${att?.name ? `<p><b>Attendant:</b> ${esc(att.name)}${att.relation ? ` (${esc(att.relation)})` : ''}${att.phone ? ` · ${esc(att.phone)}` : ''}</p>` : ''}
    </div>
    ${signatures(doc?.name)}`,
  );
}

/**
 * A4 Discharge Certificate (RIC style, phase 7): diagnosis, course, discharge
 * medicines with an Urdu line each, Urdu instructions, MO + Consultant signatures.
 */
export function dischargeCertificateHtml(d: AdmissionDetailView, meds: DischargeMedicineView[], business: BusinessSettingsView): string {
  const a = d.admission;
  const s = a.discharge?.summary ?? {};
  const doc = d.doctors.find((x) => x._id === a.doctorId);
  const block = (t: string, v?: string) => (v ? `<h3>${t}</h3><div>${nl2br(v)}</div>` : '');
  const rows = meds
    .map(
      (m, i) =>
        `<tr><td>${i + 1}</td><td><b>${esc(m.drug)}</b>${m.dose ? ` ${esc(m.dose)}` : ''}</td><td>${esc(m.frequency)}</td><td>${esc(m.duration)}</td><td>${esc(m.instructions)}</td><td class="ur">${esc(m.urdu)}</td></tr>`,
    )
    .join('');
  const procedures = d.procedures.filter((p) => p.status === 'completed').map((p) => `${p.name} (${formatPkDateTime(p.scheduledAt)})`).join('\n');
  return a4(
    business,
    `Discharge certificate ${d.number}`,
    `${extraCss}<div class="title">Discharge Certificate</div>${patientBlock(d)}
    ${block('Diagnosis', s.diagnosis || a.diagnosis)}
    ${block('Presenting complaint', a.complaint)}
    ${block('Procedures', s.procedures || procedures)}
    ${block('Course in hospital / treatment', s.treatment)}
    <h3>Medicines on discharge</h3>
    ${
      meds.length
        ? `<table class="t"><thead><tr><th>#</th><th>Medicine</th><th>How often</th><th>For</th><th>Instructions</th><th style="text-align:right">ہدایات</th></tr></thead><tbody>${rows}</tbody></table>`
        : '<div>None.</div>'
    }
    ${block('Advice', s.advice)}
    ${s.followUp ? `<div class="box"><b>Follow-up:</b> ${nl2br(s.followUp)}</div>` : ''}
    <div class="box ur">دوائیں ڈاکٹر کی ہدایت کے مطابق وقت پر لیں اور خود سے بند نہ کریں۔ بخار، سانس لینے میں تکلیف، سینے میں درد، بے ہوشی یا خون آنے کی صورت میں فوراً ہسپتال آئیں۔ اگلے معائنے پر یہ کاغذ اور تمام رپورٹس ساتھ لائیں۔</div>
    <div class="sign"><div>Medical Officer<br>(name, signature)</div><div>${esc(doc?.name ?? 'Consultant')}${doc?.qualification ? `<br>${esc(doc.qualification)}` : ''}${doc?.pmdcNumber ? `<br>PMDC ${esc(doc.pmdcNumber)}` : ''}<br>Consultant</div></div>`,
  );
}
