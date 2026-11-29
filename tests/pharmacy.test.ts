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
