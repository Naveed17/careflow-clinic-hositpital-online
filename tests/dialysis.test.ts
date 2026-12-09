import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitCheque } from '../src/lib/dialysis';

const sum = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x, 0) * 100) / 100;

test('cheque shared by sessions after percent tax', () => {
  const s = splitCheque([{ id: 'a', sessions: 4 }, { id: 'b', sessions: 2 }, { id: 'c', sessions: 2 }], 80000, 'percent', 10);
  assert.equal(s.tax, 8000);
  assert.equal(s.net, 72000);
  assert.equal(s.totalSessions, 8);
  assert.equal(s.perSessionNet, 9000);
  assert.deepEqual(s.rows.map((r) => r.net), [36000, 18000, 18000]);
  assert.deepEqual(s.rows.map((r) => r.tax), [4000, 2000, 2000]);
});

test('fixed tax and uneven split still add up to the cheque', () => {
  const s = splitCheque([{ id: 'a', sessions: 1 }, { id: 'b', sessions: 1 }, { id: 'c', sessions: 1 }], 1000, 'fixed', 100);
  assert.equal(s.net, 900);
  assert.equal(sum(s.rows.map((r) => r.net)), 900);
  assert.equal(sum(s.rows.map((r) => r.gross)), 1000);
  assert.equal(sum(s.rows.map((r) => r.tax)), 100);
  const odd = splitCheque([{ id: 'a', sessions: 3 }, { id: 'b', sessions: 7 }], 1000.01, 'percent', 4.5);
  assert.equal(sum(odd.rows.map((r) => r.net)), odd.net);
  assert.equal(sum(odd.rows.map((r) => r.tax)), odd.tax);
});

test('tax cannot exceed the cheque', () => {
  const s = splitCheque([{ id: 'a', sessions: 1 }], 500, 'fixed', 900);
  assert.equal(s.tax, 500);
  assert.equal(s.net, 0);
});
