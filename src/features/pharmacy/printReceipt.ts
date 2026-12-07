'use client';

import type { BusinessSettingsView } from '@/lib/client-types';
import { formatRs, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/money';
import { formatPkDateTime } from '@/lib/tz';
import type { SaleView } from './types';

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** POS receipt / return voucher (thermal). Invoice number printed large to type or scan back. */
export function saleReceiptHtml(sale: SaleView, business: BusinessSettingsView): string {
  const w = business.settings.printerWidth === '58mm' ? 58 : 80;
  const isReturn = sale.type === 'return';
  const rows = sale.items
    .map(
      (i) => `<tr><td colspan="2">${esc(i.name)}</td></tr>
      <tr><td class="sm">&nbsp;${i.displayQty} ${esc(i.sellUnit === 'pack' ? i.unitLabel : i.unitLabel ?? '')} × ${esc(formatRs(i.unitPrice))}${i.discountPct ? ` −${i.discountPct}%` : ''}</td><td class="r">${esc(formatRs(i.lineTotal))}</td></tr>`,
    )
    .join('');
  const pay = sale.payments
    .map((p) => `<tr><td>${esc(PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method)}</td><td class="r">${esc(formatRs(p.amount))}</td></tr>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(sale.invoiceNumber)}</title><style>
  @page { size: ${w}mm auto; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: economy; print-color-adjust: economy; }
  html, body { background: #fff; color: #000; margin: 0; }
  body { width: ${w}mm; padding: 3mm ${w === 58 ? 2 : 4}mm; font: ${w === 58 ? 10 : 11}px/1.35 Arial, sans-serif; }
  .c { text-align: center; } h1 { font-size: 14px; margin: 0; } .t { font-weight: 700; letter-spacing: 1px; }
  .inv { font-size: 18px; font-weight: 900; letter-spacing: 1px; } .rule { border-top: 1px dashed #000; margin: 2mm 0; }
  table { width: 100%; border-collapse: collapse; } td { padding: 0.3mm 0; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; padding-left: 2mm; } .b td { font-weight: 700; } .sm { font-size: 9.5px; }
  </style></head><body>
  <div class="c">${business.logo ? `<img src="${esc(business.logo)}" alt="" style="max-height:14mm;max-width:70%;filter:grayscale(1) contrast(1.4);margin-bottom:1mm"><br>` : ''}<h1>${esc(business.name)}</h1>${business.address ? `<div class="sm">${esc(business.address)}</div>` : ''}${business.phone ? `<div class="sm">Tel: ${esc(business.phone)}</div>` : ''}${business.settings.receiptHeader ? `<div class="sm">${esc(business.settings.receiptHeader)}</div>` : ''}</div>
  <div class="rule"></div>
  <div class="c t">${isReturn ? 'RETURN VOUCHER' : sale.admissionLabel ? 'WARD MEDICINES' : 'SALE RECEIPT'}</div>
  <div class="c inv">${esc(sale.invoiceNumber)}</div>
  <div class="c sm">${esc(formatPkDateTime(sale.createdAt))}${business.settings.showCashierOnReceipt !== false && sale.cashierName ? ` · ${esc(sale.cashierName)}` : ''}</div>
  ${sale.customerName && business.settings.showCustomerOnReceipt !== false ? `<div class="c sm">Customer: ${esc(sale.customerName)}</div>` : ''}
  ${sale.admissionLabel ? `<div class="c sm">Charged to ${esc(sale.admissionLabel)}</div>` : ''}
  <div class="rule"></div>
  <table>${rows}</table>
  <div class="rule"></div>
  <table>
    ${sale.lineDiscount ? `<tr><td>Item discounts</td><td class="r">-${esc(formatRs(sale.lineDiscount))}</td></tr>` : ''}
    ${sale.billDiscount ? `<tr><td>Bill discount</td><td class="r">-${esc(formatRs(sale.billDiscount))}</td></tr>` : ''}
    <tr class="b"><td>${isReturn ? 'Refund' : 'Total'}</td><td class="r">${esc(formatRs(sale.grandTotal))}</td></tr>
    ${pay}
  </table>
  ${sale.reason ? `<div class="sm">Reason: ${esc(sale.reason)}</div>` : ''}
  <div class="rule"></div>
  <div class="c sm">${esc(business.settings.receiptFooter || 'Medicines once sold are returned only with this receipt.')}</div>
  <div class="c sm">Powered by Carefellow</div>
</body></html>`;
}
