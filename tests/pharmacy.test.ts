/**
 * Pharmacy rules (handover section 8, rule 8: FIFO by earliest expiry). Run: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineTotal, normalizeExpiry, pickFifo, stockOf } from '../src/lib/pharmacy';

const B = 'branch-1';
const batches = [
  { _id: 'late', branchId: B, batchNumber: 'L1', expiry: '2027-06-30', quantity: 50, purchasePrice: 4 },
  { _id: 'soon', branchId: B, batchNumber: 'S1', expiry: '2026-12-31', quantity: 20, purchasePrice: 3 },
  { _id: 'expired', branchId: B, batchNumber: 'X1', expiry: '2026-11-01', quantity: 100, purchasePrice: 2 },
  { _id: 'other', branchId: 'branch-2', batchNumber: 'O1', expiry: '2026-12-01', quantity: 100, purchasePrice: 2 },
];

test('FIFO takes the earliest expiry first, across batches', () => {
  const p = pickFifo(batches, B, 30, '2026-11-29')!;
  assert.deepEqual(p.map((x) => [x.batchId, x.quantity]), [['soon', 20], ['late', 10]]);
});

test('never sells expired stock or another branch’s stock', () => {
  assert.equal(pickFifo(batches, B, 71, '2026-11-29'), null); // only 70 sellable here
  assert.equal(stockOf(batches, B, '2026-11-29'), 70);
  assert.equal(stockOf(batches, B), 170); // incl. expired, for write-off screens
});

test('line total with discount %', () => {
  assert.equal(lineTotal(10, 12.5, 0), 125);
  assert.equal(lineTotal(2, 100, 10), 180);
});

test('box expiry MM/YY → last day of month', () => {
  assert.equal(normalizeExpiry('02/28'), '2028-02-29');
  assert.equal(normalizeExpiry('12/2026'), '2026-12-31');
  assert.equal(normalizeExpiry('2027-03'), '2027-03-31');
  assert.equal(normalizeExpiry('2027-03-15'), '2027-03-15');
  assert.equal(normalizeExpiry('13/27'), null);
});

/* ── Stock-out reasons, supplier terms, CSV ── */
import { addDays, medicinesFromCsv, MEDICINE_CSV_COLUMNS, overdueAmount, parseCsv, STOCK_OUT_REASONS, toCsv } from '../src/lib/pharmacy';

test('overdue = balance beyond bills inside the credit window', () => {
  assert.equal(overdueAmount(50000, 30, [20000, 10000]), 20000);
  assert.equal(overdueAmount(20000, 30, [25000]), 0);
  assert.equal(overdueAmount(20000, 0, []), 0); // cash supplier: no credit terms
  assert.equal(overdueAmount(-500, 30, []), 0); // we paid in advance
});

test('addDays crosses months and years', () => {
  assert.equal(addDays('2026-12-25', 10), '2027-01-04');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('stock-out reasons map to known stock move kinds', () => {
  const kinds = new Set(['damage', 'expired', 'loss', 'internal', 'supplier_return']);
  for (const r of STOCK_OUT_REASONS) assert.ok(kinds.has(r.kind), r.value);
  assert.equal(new Set(STOCK_OUT_REASONS.map((r) => r.value)).size, STOCK_OUT_REASONS.length);
});

test('CSV: quotes, commas, CRLF and BOM', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n\r\n'), [
    ['a', 'b'],
    ['x, y', 'say "hi"'],
  ]);
  const rows = [['Panadol 500mg', 'A "1"', 'line\nbreak', 3]];
  assert.deepEqual(parseCsv(toCsv(rows)), [['Panadol 500mg', 'A "1"', 'line\nbreak', '3']]);
});

test('medicine CSV import matches headers loosely', () => {
  const rows = medicinesFromCsv('Name,Generic,Price,Pack Size,Rack,Rx\nPanadol 500mg,Paracetamol,3,10,A1,yes\n,,,,,\n');
  assert.deepEqual(rows, [{ name: 'Panadol 500mg', genericName: 'Paracetamol', salePrice: '3', unitsPerPack: '10', rackLocation: 'A1', prescriptionRequired: 'yes' }]);
  const round = medicinesFromCsv(toCsv([[...MEDICINE_CSV_COLUMNS], MEDICINE_CSV_COLUMNS.map((c) => (c === 'name' ? 'Brufen' : ''))]));
  assert.deepEqual(round, [{ name: 'Brufen' }]);
});
