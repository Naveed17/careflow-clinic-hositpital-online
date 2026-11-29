import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcPayroll, dateRange, daysInMonth } from '../src/lib/hr';

test('days in month', () => {
  assert.equal(daysInMonth('2026-02'), 28);
  assert.equal(daysInMonth('2026-11'), 30);
  assert.equal(dateRange('2026-11-29', '2026-12-02').length, 4);
});

test('absent days are deducted per day', () => {
  const r = calcPayroll({ baseSalary: 30000, month: '2026-11', unpaidDays: 2 });
  assert.equal(r.absentDeduction, 2000);
  assert.equal(r.net, 28000);
});

test('advance recovered, never more than gross', () => {
  const r = calcPayroll({ baseSalary: 30000, month: '2026-11', unpaidDays: 0, allowance: 2000, advanceOutstanding: 5000 });
  assert.equal(r.advanceDeduction, 5000);
  assert.equal(r.net, 27000);
  const big = calcPayroll({ baseSalary: 10000, month: '2026-11', unpaidDays: 0, advanceOutstanding: 50000 });
  assert.equal(big.advanceDeduction, 10000);
  assert.equal(big.net, 0);
  const part = calcPayroll({ baseSalary: 10000, month: '2026-11', unpaidDays: 0, advanceOutstanding: 5000, advanceDeduction: 1000 });
  assert.equal(part.net, 9000);
});
