'use client';

import type { BusinessSettingsView } from '@/lib/client-types';
import { formatPkDateTime } from '@/lib/tz';
import { ageLabel } from '@/lib/opd';
import { labNo, type LabOrderDetail } from './types';

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
const nl2br = (s?: string) => esc(s).replace(/\n/g, '<br>');
const shortDate = (d?: string) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Karachi' }) : '');

/**
 * A4 lab / radiology report (handover 6.18, phase 9): trend (latest + 2
 * previous), CRITICAL marking, measurement grid for narrative reports,
 * entered-by / verified-by and the hospital's signatories. White paper, black ink.
 */
export function labReportHtml(detail: LabOrderDetail, business: BusinessSettingsView): string {
  const o = detail.order;
  const p = o.patientSnapshot;
  const prev = detail.previous ?? [];
  const flagText = (f: string, critical?: boolean) => (critical ? 'CRITICAL' : f === 'H' ? 'High' : f === 'L' ? 'Low' : f === 'A' ? 'Abnormal' : '');
  // Keep a heading only when something under it has a value.
  const kept = o.results.filter((r, i) => {
    if (!r.heading) return !!r.value;
    for (let j = i + 1; j < o.results.length && !o.results[j].heading; j++) if (o.results[j].value) return true;
    return false;
  });
  const cols = 5 + prev.length;
  const rows = kept
    .map((r) => {
      if (r.heading) return `<tr class="hd"><td colspan="${cols}">${esc(r.name)}</td></tr>`;
      const trend = prev
        .map((pr) => {
          const x = pr.results.find((y) => y.key === r.key);
          return `<td class="pv">${esc(x?.value ?? '—')}${x?.flag ? ` ${esc(x.flag)}` : ''}</td>`;
        })
        .join('');
      return `<tr class="${r.critical ? 'crit' : r.flag ? 'abn' : ''}">
        <td>${esc(r.name)}</td>
        <td class="v">${esc(r.value)}</td>
        <td>${esc(r.unit)}</td>
        <td class="rg">${nl2br(r.range)}</td>
        ${trend}
        <td class="f">${esc(flagText(r.flag, r.critical))}</td>
      </tr>`;
    })
    .join('');
  const measures = (o.measurements ?? []).filter((m) => m.value);
  const signers = business.settings.labSignatories ?? [];

  return `<!doctype html><html><head><meta charset="utf-8"><title>${labNo(o.labNumber)} ${esc(o.testName)}</title>
<style>
  @page { size: A4; margin: 14mm 14mm 18mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: economy; print-color-adjust: economy; }
  html, body { background: #fff; color: #000; margin: 0; font: 12px/1.45 Arial, sans-serif; }
  .head { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #000; padding-bottom: 8px; }
  .head img { height: 56px; }
  .head h1 { margin: 0; font-size: 20px; }
  .head .sub { font-size: 11px; }
  .title { text-align: center; font-weight: 700; font-size: 15px; letter-spacing: 1px; margin: 10px 0 8px; text-transform: uppercase; }
  .stat { display: inline-block; border: 1.5px solid #000; padding: 0 6px; margin-left: 6px; font-size: 12px; }
  .pt { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 24px; border: 1px solid #000; padding: 8px 10px; margin-bottom: 12px; }
  .pt b { display: inline-block; min-width: 90px; }
  table.res { width: 100%; border-collapse: collapse; }
  table.res th { text-align: left; border-bottom: 1.5px solid #000; padding: 5px 6px; font-size: 11px; text-transform: uppercase; }
  table.res td { border-bottom: 1px solid #ccc; padding: 5px 6px; }
  td.v { font-weight: 700; } td.pv { font-size: 11px; }
  tr.abn td { font-weight: 700; }
  tr.crit td { font-weight: 900; border-top: 1.5px solid #000; border-bottom: 1.5px solid #000; }
  td.f { font-weight: 700; }
  td.rg { font-size: 11px; }
  tr.hd td { font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 1px solid #000; padding-top: 9px; }
  .method { text-align: center; font-size: 11px; margin: -4px 0 8px; }
  .note { font-size: 11px; margin-top: 10px; border-top: 1px solid #ccc; padding-top: 6px; }
  .crit-note { border: 1.5px solid #000; padding: 6px 8px; margin-top: 8px; font-weight: 700; }
  .grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 4px 18px; border: 1px solid #000; padding: 8px 10px; }
  .block h3 { font-size: 13px; margin: 14px 0 4px; text-transform: uppercase; }
  .sign { display: flex; justify-content: space-between; gap: 18px; margin-top: 46px; font-size: 11px; }
  .sign div { border-top: 1px solid #000; padding-top: 4px; flex: 1; text-align: center; }
  .meta { font-size: 10px; margin-top: 10px; }
  .foot { position: fixed; bottom: 0; left: 0; right: 0; font-size: 9px; text-align: center; color: #000; }
</style></head><body>
  <div class="head">
    ${business.logo ? `<img src="${esc(business.logo)}" alt="">` : ''}
    <div>
      <h1>${esc(business.name)}</h1>
      <div class="sub">${esc([business.address, business.phone && `Tel: ${business.phone}`].filter(Boolean).join(' · '))}</div>
    </div>
  </div>
  <div class="title">${esc(o.category === 'radiology' ? 'Radiology Report' : 'Laboratory Report')}: ${esc(o.testName)}${o.priority === 'stat' ? '<span class="stat">STAT</span>' : ''}</div>
  ${detail.method ? `<div class="method">Method: ${esc(detail.method)}</div>` : ''}
  <div class="pt">
    <div><b>Patient</b> ${esc(p.name)}${p.guardian ? ` ${esc(p.guardian)}` : ''}</div>
    <div><b>Lab #</b> ${labNo(o.labNumber)}</div>
    <div><b>MR #</b> ${p.mrNumber}</div>
    <div><b>Ref</b> ${esc(o.source.label ?? '')}</div>
    <div><b>Age / Sex</b> ${esc([ageLabel(p), p.gender].filter(Boolean).join(' / ') || '—')}</div>
    <div><b>Specimen</b> ${esc(detail.specimen ?? '—')}</div>
    <div><b>Collected</b> ${o.sampleCollectedAt ? formatPkDateTime(o.sampleCollectedAt) : '—'}</div>
    <div><b>Received</b> ${o.sampleReceivedAt ? formatPkDateTime(o.sampleReceivedAt) : '—'}</div>
    <div><b>Reported</b> ${o.reportedAt ? formatPkDateTime(o.reportedAt) : 'DRAFT, not final'}</div>
    <div><b>Verified</b> ${o.verifiedAt ? `${formatPkDateTime(o.verifiedAt)}` : '—'}</div>
  </div>
  ${
    rows
      ? `<table class="res"><thead><tr><th>Test</th><th>Result</th><th>Unit</th><th>Normal range</th>${prev.map((pr) => `<th>${esc(shortDate(pr.reportedAt))}</th>`).join('')}<th>Flag</th></tr></thead><tbody>${rows}</tbody></table>`
      : ''
  }
  ${rows && detail.reportNote ? `<div class="note">${nl2br(detail.reportNote)}</div>` : ''}
  ${o.criticalNote ? `<div class="crit-note">Critical value reported to: ${esc(o.criticalNote)}</div>` : ''}
  ${measures.length ? `<div class="block"><h3>Measurements</h3><div class="grid">${measures.map((m) => `<div>${esc(m.label)}: <b>${esc(m.value)}</b> ${esc(m.unit)}</div>`).join('')}</div></div>` : ''}
  ${o.findings ? `<div class="block"><h3>Findings</h3><div>${nl2br(o.findings)}</div></div>` : ''}
  ${o.impression ? `<div class="block"><h3>Impression</h3><div><b>${nl2br(o.impression)}</b></div></div>` : ''}
  ${o.remarks ? `<div class="block"><h3>Remarks</h3><div>${nl2br(o.remarks)}</div></div>` : ''}
  <div class="sign">
    <div>Entered by<br>${esc(o.enteredByName ?? '')}</div>
    ${o.verifiedByName ? `<div>Verified by<br>${esc(o.verifiedByName)}</div>` : ''}
    ${signers.length ? signers.map((s) => `<div>${esc(s.name)}${s.title ? `<br>${esc(s.title)}` : ''}</div>`).join('') : `<div>${o.category === 'radiology' ? 'Radiologist' : 'Pathologist'}</div>`}
  </div>
  ${prev.length ? `<div class="meta">Earlier results shown for comparison (${prev.map((pr) => `${labNo(pr.labNumber)} ${esc(shortDate(pr.reportedAt))}`).join(', ')}).</div>` : ''}
  <div class="foot">This report is for the referring doctor. Results should be read with the clinical picture. · Powered by Carefellow</div>
</body></html>`;
}
