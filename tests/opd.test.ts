/**
 * OPD money rules (handover 6.2, section 8 rule 2). Run: npm test
 * Pure functions only, no database.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consultationPrice, regionFromCnic, tokenTotals, lineRefundable, type TokenLike } from '../src/lib/opd';

const line = (price: number, discount = 0, refunds: { amount: number; method: string }[] = [], payerShare: 'patient' | 'scheme' = 'patient') => ({
  price,
  discount,
  payerShare,
  refunds,
});

test('fee types', () => {
  assert.equal(consultationPrice('full', 1000), 1000);
  assert.equal(consultationPrice('half', 1000), 500);
  assert.equal(consultationPrice('half', 750), 375);
  assert.equal(consultationPrice('free', 1000), 0);
  assert.equal(consultationPrice('custom', 1000, 300), 300);
});

test('paid in full in cash', () => {
  const t: TokenLike = { status: 'waiting', charges: [line(1000, 100), line(500)], payments: [{ amount: 1400, method: 'cash' }] };
  const r = tokenTotals(t);
  assert.equal(r.billed, 1400);
  assert.equal(r.patientNet, 1400);
  assert.equal(r.paidNet, 1400);
  assert.equal(r.due, 0);
});

test('short payment goes to khata, nothing due', () => {
  const t: TokenLike = {
    status: 'waiting',
    charges: [line(1000)],
    payments: [
      { amount: 600, method: 'cash' },
      { amount: 400, method: 'credit' },
    ],
  };
  const r = tokenTotals(t);
  assert.equal(r.paidNet, 600);
  assert.equal(r.onCredit, 400);
  assert.equal(r.due, 0);
});

test('test added later is due until collected', () => {
  const t: TokenLike = { status: 'waiting', charges: [line(1000), line(800)], payments: [{ amount: 1000, method: 'cash' }] };
  assert.equal(tokenTotals(t).due, 800);
});

test('cash refund lowers bill and received equally', () => {
  const t: TokenLike = {
    status: 'done',
    charges: [line(1000, 0, [{ amount: 300, method: 'cash' }])],
    payments: [{ amount: 1000, method: 'cash' }],
  };
  const r = tokenTotals(t);
  assert.equal(r.patientNet, 700);
  assert.equal(r.paidNet, 700);
  assert.equal(r.refunded, 300);
  assert.equal(r.due, 0);
  assert.equal(lineRefundable(t.charges[0]), 700);
});

test('refund taken off khata does not touch cash', () => {
  const t: TokenLike = {
    status: 'done',
    charges: [line(1000, 0, [{ amount: 400, method: 'credit' }])],
    payments: [
      { amount: 600, method: 'cash' },
      { amount: 400, method: 'credit' },
      { amount: -400, method: 'credit' },
    ],
  };
  const r = tokenTotals(t);
  assert.equal(r.paidNet, 600);
  assert.equal(r.onCredit, 0);
  assert.equal(r.patientNet, 600);
  assert.equal(r.due, 0);
});

test('govt card: patient pays 0, scheme owes all', () => {
  const t: TokenLike = { status: 'waiting', charges: [line(1000, 0, [], 'scheme'), line(500, 0, [], 'scheme')], payments: [] };
  const r = tokenTotals(t);
  assert.equal(r.patientNet, 0);
  assert.equal(r.schemeDue, 1500);
  assert.equal(r.due, 0);
});

test('cancel with unpaid line waived leaves nothing due', () => {
  // 1000 consultation paid cash, 500 test unpaid; cancel refunds 1000 cash and waives 500.
  const t: TokenLike = {
    status: 'cancelled',
    charges: [line(1000, 0, [{ amount: 1000, method: 'cash' }]), line(500, 0, [{ amount: 500, method: 'credit' }])],
    payments: [{ amount: 1000, method: 'cash' }],
  };
  const r = tokenTotals(t);
  assert.equal(r.patientNet, 0);
  assert.equal(r.paidNet, 0);
  assert.equal(r.due, 0);
});

test('CNIC region guess', () => {
  assert.equal(regionFromCnic('35301-1234567-1'), 'punjab');
  assert.equal(regionFromCnic('17301-1234567-1'), 'kpk');
  assert.equal(regionFromCnic('42101-1234567-1'), 'sindh');
  assert.equal(regionFromCnic(''), null);
});
