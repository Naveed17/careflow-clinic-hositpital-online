'use client';

import type { BusinessSettingsView } from '@/lib/client-types';
import { formatPkDateTime } from '@/lib/tz';
import { ageLabel } from '@/lib/opd';
import { labNo, type LabOrderDetail } from './types';
import { code39Svg } from '@/lib/barcode';
import { printBrand } from '@/lib/printBrand';

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
const nl2br = (s?: string) => esc(s).replace(/\n/g, '<br>');
const shortDate = (d?: string) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Karachi' }) : '');

const FLASK = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v6L4.5 18.5A2 2 0 0 0 6.2 21.5h11.6a2 2 0 0 0 1.7-3L14 9V3"/><path d="M7 15h10"/></svg>`;

type Status = { cls: string; icon: string; text: string };
function statusOf(flag: string, critical?: boolean): Status {
  if (critical) return { cls: 'crit', icon: '✕', text: flag === 'L' ? 'Critical low' : flag === 'H' ? 'Critical high' : 'Critical' };
  if (flag === 'H') return { cls: 'hi', icon: '↑', text: 'High' };
  if (flag === 'L') return { cls: 'hi', icon: '↓', text: 'Low' };
  if (flag === 'A') return { cls: 'hi', icon: '!', text: 'Abnormal' };
  return { cls: 'ok', icon: '✓', text: 'Normal' };
}

/**
 * A4 lab / radiology report, clean teal / navy look: header with logo and
 * barcodes, teal "Laboratory Report" band, patient card, test title bar,
 * results table (Test | Result | Unit | Reference range | Status) with
 * colour-coded status marks, a small key ("What do your results mean?"),
 * signatories and a teal wave footer with address and phone.
 * Keeps trend (2 earlier reports), CRITICAL marking, critical-call note and
 * the narrative sections for radiology.
 */
export function labReportHtml(detail: LabOrderDetail, business: BusinessSettingsView): string {
  const o = detail.order;
  const p = o.patientSnapshot;
  const prev = detail.previous ?? [];
  // Keep a heading only when something under it has a value.
  const kept = o.results.filter((r, i) => {
    if (!r.heading) return !!r.value;
    for (let j = i + 1; j < o.results.length && !o.results[j].heading; j++) if (o.results[j].value) return true;
    return false;
  });
  const cols = 5 + prev.length;
  let zebra = 0;
  const rows = kept
    .map((r) => {
      if (r.heading) {
        zebra = 0;
        return `<tr class="hd"><td colspan="${cols}">${esc(r.name)}</td></tr>`;
      }
      const st = statusOf(r.flag, r.critical);
      const trend = prev
        .map((pr) => {
          const x = pr.results.find((y) => y.key === r.key);
          return `<td class="pv">${esc(x?.value ?? '—')}${x?.flag ? ` <span class="pf">${esc(x.flag)}</span>` : ''}</td>`;
        })
        .join('');
      return `<tr class="${zebra++ % 2 ? 'z ' : ''}${st.cls}">
        <td class="nm">${esc(r.name)}</td>
        <td class="v">${esc(r.value)}</td>
        <td class="un">${esc(r.unit)}</td>
        <td class="rg">${nl2br(r.range)}</td>
        ${trend}
        <td class="st"><span class="dot">${st.icon}</span>${esc(st.text)}</td>
      </tr>`;
    })
    .join('');
  const hasAbnormal = kept.some((r) => !r.heading && (r.flag || r.critical));
  const measures = (o.measurements ?? []).filter((m) => m.value);
  const signers = business.settings.labSignatories ?? [];
  const consultant = detail.consultant ? (/^dr\.?\s/i.test(detail.consultant) ? detail.consultant : `Dr ${detail.consultant}`) : '';
  const field = (k: string, v: string) => `<div class="f"><span>${esc(k)}</span><b>${v || '—'}</b></div>`;
  const isRad = o.category === 'radiology';
  const c = printBrand(business);

  return `<!doctype html><html><head><meta charset="utf-8"><title>${labNo(o.labNumber)} ${esc(o.testName)}</title>
<style>
  @page { size: A4; margin: 9mm 10mm 6mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  :root { --teal: ${c.primary}; --teal-d: ${c.primaryDark}; --teal-l: ${c.primaryLight}; --teal-m: ${c.primarySoft}; --navy: ${c.secondary}; --muted: #5d7380; --ok: #2e9d57; --warn: #e29a1b; --bad: #d23b3b; }
  html, body { background: #fff; color: var(--navy); margin: 0; font: 12px/1.45 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; }
  table.wrap { width: 100%; border-collapse: collapse; } table.wrap > * > tr > td { padding: 0; }
  .fspace { height: 46mm; }
  .head { display: flex; align-items: center; gap: 12px; padding-bottom: 8px; }
  .head img { height: 62px; }
  .brand { flex: 1; }
  .brand h1 { margin: 0; font: 800 25px/1.1 Georgia, 'Times New Roman', serif; color: var(--navy); letter-spacing: 0.3px; text-transform: uppercase; }
  .brand .tag { margin-top: 3px; padding-top: 3px; border-top: 1.5px solid var(--teal); display: inline-block; font-size: 11px; color: var(--muted); }
  .codes { display: flex; gap: 10px; text-align: center; font-size: 8.5px; color: var(--muted); letter-spacing: 1px; }
  .codes .bc { width: 96px; height: 28px; margin-bottom: 2px; }
  .codes .bc svg { display: block; width: 100%; height: 100%; }
  .card { border: 1px solid var(--teal-m); border-radius: 10px; overflow: hidden; }
  .band { background: linear-gradient(90deg, var(--teal-d), var(--teal)); color: #fff; display: flex; align-items: center; justify-content: space-between; padding: 8px 14px; }
  .band .t { display: flex; align-items: center; gap: 8px; font-weight: 700; letter-spacing: 1.5px; font-size: 13px; text-transform: uppercase; }
  .band .t i { display: inline-flex; width: 26px; height: 26px; border-radius: 50%; background: rgba(255,255,255,.18); align-items: center; justify-content: center; }
  .band .n { font-size: 11px; opacity: .95; }
  .band .stat { background: #fff; color: var(--bad); border-radius: 4px; padding: 1px 7px; font-weight: 800; margin-left: 8px; letter-spacing: 1px; font-size: 10.5px; }
  .pt { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px 18px; padding: 10px 14px 11px; background: #f7fbfc; }
  .pt .f span { display: block; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.8px; color: var(--muted); }
  .pt .f b { font-size: 12.5px; font-weight: 700; }
  .pt .f.name b { font-size: 14px; text-transform: uppercase; }
  .ttl { margin: 12px 0 6px; display: flex; align-items: baseline; justify-content: space-between; gap: 10px; border-left: 4px solid var(--teal); padding: 2px 0 2px 10px; }
  .ttl b { font-size: 15px; text-transform: uppercase; letter-spacing: 0.4px; }
  .ttl span { color: var(--muted); font-size: 11px; }
  table.res { width: 100%; border-collapse: separate; border-spacing: 0; border: 1px solid var(--teal-m); border-radius: 10px; overflow: hidden; }
  table.res th { background: var(--teal); color: #fff; text-align: left; font-size: 10.5px; font-weight: 700; letter-spacing: 0.8px; text-transform: uppercase; padding: 7px 10px; }
  table.res th small { display: block; font-weight: 400; letter-spacing: 0; text-transform: none; opacity: .9; font-size: 8.5px; }
  table.res td { padding: 6px 10px; border-top: 1px solid #e3eef0; vertical-align: middle; }
  tr.z td { background: #f8fbfc; }
  tr.hd td { background: var(--teal-l); color: var(--teal-d); font-weight: 800; font-size: 11px; letter-spacing: 0.8px; text-transform: uppercase; padding: 6px 10px; }
  td.nm { font-weight: 500; }
  td.v { font-weight: 800; font-size: 13px; white-space: nowrap; }
  td.un, td.rg { color: #34505f; }
  td.rg { font-size: 11px; }
  td.pv { color: var(--muted); font-size: 11px; white-space: nowrap; }
  .pf { font-weight: 700; }
  td.st { white-space: nowrap; font-size: 11px; font-weight: 600; }
  .dot { display: inline-flex; width: 16px; height: 16px; border-radius: 50%; align-items: center; justify-content: center; color: #fff; font-size: 10px; font-weight: 900; margin-right: 5px; vertical-align: middle; font-style: normal; }
  tr.ok .dot { background: var(--ok); } tr.ok td.st { color: var(--ok); }
  tr.hi .dot { background: var(--warn); } tr.hi td.st, tr.hi td.v { color: #b86f00; }
  tr.crit .dot { background: var(--bad); } tr.crit td.st, tr.crit td.v { color: var(--bad); } tr.crit td { background: #fdf0f0; }
  .key { display: flex; align-items: center; gap: 18px; margin-top: 10px; padding: 7px 12px; border: 1px solid var(--teal-m); border-radius: 10px; font-size: 10.5px; color: var(--muted); }
  .key b { color: var(--navy); font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.6px; }
  .key span { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
  .key b { white-space: nowrap; margin-right: auto; }
  .key .dot { margin: 0; }
  .note { font-size: 11px; color: #34505f; margin-top: 10px; background: #f7fbfc; border-radius: 8px; padding: 8px 12px; }
  .crit-note { border: 1.5px solid var(--bad); color: var(--bad); background: #fdf0f0; border-radius: 8px; padding: 7px 12px; margin-top: 10px; font-weight: 700; }
  .grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 4px 18px; border: 1px solid var(--teal-m); border-radius: 10px; padding: 8px 12px; }
  .block h3 { font-size: 12px; margin: 14px 0 5px; text-transform: uppercase; letter-spacing: 0.8px; color: var(--teal-d); }
  .meta { font-size: 9.5px; color: var(--muted); margin-top: 10px; }
  .disc { font-size: 10px; color: var(--muted); font-style: italic; margin-top: 8px; }
  .wm { position: fixed; top: 38%; left: 0; right: 0; text-align: center; opacity: 0.05; z-index: 0; pointer-events: none; }
  .wm img { width: 280px; }
  .content { position: relative; z-index: 1; }
  .foot { position: fixed; left: 0; right: 0; bottom: 0; }
  .sign { display: flex; justify-content: space-between; gap: 14px; padding: 0 0 6px; }
  .sign .s { flex: 1; text-align: center; font-size: 10.5px; color: var(--muted); line-height: 1.3; }
  .sign .s:first-child { text-align: left; } .sign .s:last-child { text-align: right; }
  .sign .s b { display: block; color: var(--navy); font-size: 13px; border-top: 1px solid #b9cfd4; padding-top: 4px; margin-bottom: 1px; }
  .wave { display: block; width: 100%; height: 14px; margin-bottom: -1px; }
  .bar { background: var(--teal); color: #fff; padding: 6px 14px 8px; border-radius: 0 0 10px 10px; display: flex; justify-content: space-between; align-items: center; font-size: 11px; }
  .bar b { font-weight: 700; letter-spacing: 0.3px; }
  .bar small { opacity: .85; font-size: 9px; }
</style></head><body>
  ${business.logo ? `<div class="wm"><img src="${esc(business.logo)}" alt=""></div>` : ''}
  <table class="wrap"><tfoot><tr><td><div class="fspace"></div></td></tr></tfoot><tbody><tr><td><div class="content">
  <div class="head">
    ${business.logo ? `<img src="${esc(business.logo)}" alt="">` : ''}
    <div class="brand">
      <h1>${esc(business.name)}</h1>
      <div class="tag">${esc([business.address, business.phone].filter(Boolean).join('  ·  ') || 'Laboratory')}</div>
    </div>
    <div class="codes">
      <div><div class="bc">${code39Svg(labNo(o.labNumber))}</div>${labNo(o.labNumber)}</div>
      <div><div class="bc">${code39Svg(`MR-${p.mrNumber}`)}</div>MR-${esc(p.mrNumber)}</div>
    </div>
  </div>
  <div class="card">
    <div class="band">
      <div class="t"><i>${FLASK}</i>${isRad ? 'Radiology Report' : 'Laboratory Report'}${o.priority === 'stat' ? '<span class="stat">STAT</span>' : ''}</div>
      <div class="n">${labNo(o.labNumber)} · ${o.reportedAt ? esc(formatPkDateTime(o.reportedAt)) : 'DRAFT, not final'}</div>
    </div>
    <div class="pt">
      <div class="f name"><span>Patient name</span><b>${esc(p.name)}</b></div>
      ${field('Age / Sex', esc([ageLabel(p), p.gender ? p.gender[0].toUpperCase() + p.gender.slice(1) : ''].filter(Boolean).join(' / ')))}
      ${field('MR No', esc(p.mrNumber))}
      ${field('Father / Husband', esc(p.guardian ?? ''))}
      ${field('Contact No', esc(detail.patientPhone ?? ''))}
      ${field('CNIC No', esc(detail.patientCnic ?? ''))}
      ${field('Consultant', esc(consultant))}
      ${field('Reg. by', esc(o.source.label ?? ''))}
      ${field('Specimen', esc(detail.specimen ?? ''))}
      ${field('Requested', esc(formatPkDateTime(o.createdAt)))}
      ${field('Sample collected', o.sampleCollectedAt ? esc(formatPkDateTime(o.sampleCollectedAt)) : '')}
      ${field('Reported', o.reportedAt ? esc(formatPkDateTime(o.reportedAt)) : 'Draft')}
    </div>
  </div>
  <div class="ttl">
    <b>${esc(o.testName)}</b>
    <span>${esc([detail.department && `Department of ${detail.department}`, detail.method && `Method: ${detail.method}`].filter(Boolean).join('  ·  '))}</span>
  </div>
  ${
    rows
      ? `<table class="res"><thead><tr><th style="width:34%">Test</th><th>Result</th><th>Unit</th><th>Reference range</th>${prev.map((pr) => `<th>Previous<small>${esc(shortDate(pr.reportedAt))}</small></th>`).join('')}<th>Status</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="key"><b>What do your results mean?</b>
        <span><i class="dot" style="background:var(--ok)">✓</i>Normal</span>
        <span><i class="dot" style="background:var(--warn)">↑</i>High / Low: outside range</span>
        <span><i class="dot" style="background:var(--bad)">✕</i>Critical: see doctor urgently</span>
      </div>`
      : ''
  }
  ${rows && detail.reportNote ? `<div class="note">${nl2br(detail.reportNote)}</div>` : ''}
  ${o.criticalNote ? `<div class="crit-note">Critical value reported to: ${esc(o.criticalNote)}</div>` : ''}
  ${measures.length ? `<div class="block"><h3>Measurements</h3><div class="grid">${measures.map((m) => `<div>${esc(m.label)}: <b>${esc(m.value)}</b> ${esc(m.unit)}</div>`).join('')}</div></div>` : ''}
  ${o.findings ? `<div class="block"><h3>Findings</h3><div>${nl2br(o.findings)}</div></div>` : ''}
  ${o.impression ? `<div class="block"><h3>Impression</h3><div><b>${nl2br(o.impression)}</b></div></div>` : ''}
  ${o.remarks ? `<div class="block"><h3>Remarks</h3><div>${nl2br(o.remarks)}</div></div>` : ''}
  <div class="disc">${hasAbnormal ? 'Some results are outside the reference range. ' : ''}Please consult your doctor for proper interpretation of your test results.</div>
  <div class="meta">${[o.enteredByName && `Entered by ${esc(o.enteredByName)}`, o.verifiedByName && `Verified by ${esc(o.verifiedByName)}${o.verifiedAt ? ` (${esc(formatPkDateTime(o.verifiedAt))})` : ''}`, prev.length && `Earlier results for comparison: ${prev.map((pr) => `${labNo(pr.labNumber)} ${esc(shortDate(pr.reportedAt))}`).join(', ')}`].filter(Boolean).join(' · ')}</div>
  </div></td></tr></tbody></table>
  <div class="foot">
    <div class="sign">
      ${
        signers.length
          ? signers.map((s) => `<div class="s"><b>${esc(s.name)}</b>${s.title ? nl2br(s.title.replace(/\s*\|\s*/g, '\n')) : ''}</div>`).join('')
          : `<div class="s"><b>&nbsp;</b>${isRad ? 'Radiologist' : 'Pathologist'}</div>`
      }
    </div>
    <svg class="wave" viewBox="0 0 800 14" preserveAspectRatio="none"><path d="M0 14 C 150 0, 300 0, 420 7 S 680 16, 800 4 L 800 14 Z" fill="${c.primary}"/></svg>
    <div class="bar"><b>${esc([business.address, business.phone && `Phone: ${business.phone}`].filter(Boolean).join('   ·   '))}</b><small>Computer-generated report · Powered by Carefellow</small></div>
  </div>
</body></html>`;
}
