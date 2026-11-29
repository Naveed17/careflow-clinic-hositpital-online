import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryOf, grossShare, lineShare } from '../src/lib/commission';

test('fixed share is never above the line', () => {
  assert.equal(grossShare({ type: 'fixed', value: 1500 }, 1000), 1000);
  assert.equal(grossShare({ type: 'percent', value: 50 }, 1000), 500);
  assert.equal(grossShare(undefined, 1000), 0);
});

test('hospital_first: discount comes out of the hospital part first', () => {
  const r = { type: 'percent' as const, value: 50 };
  assert.equal(lineShare(r, { price: 1000, discount: 200 }, 'hospital_first'), 500);
  assert.equal(lineShare(r, { price: 1000, discount: 700 }, 'hospital_first'), 300);
});

test('proportional: share shrinks with the discount', () => {
  const r = { type: 'percent' as const, value: 50 };
  assert.equal(lineShare(r, { price: 1000, discount: 200 }, 'proportional'), 400);
  assert.equal(lineShare({ type: 'fixed', value: 600 }, { price: 1000, discount: 500 }, 'proportional'), 300);
});

test('full refund reverses the whole share', () => {
  const r = { type: 'percent' as const, value: 60 };
  assert.equal(lineShare(r, { price: 1000, refunded: 1000 }, 'hospital_first'), 0);
  assert.equal(lineShare(r, { price: 1000, refunded: 1000 }, 'proportional'), 0);
});

test('categories', () => {
  assert.equal(categoryOf('consultation'), 'opd');
  assert.equal(categoryOf('doctor_visit'), 'ipd_visit');
  assert.equal(categoryOf('procedure'), 'ot');
  assert.equal(categoryOf('pharmacy'), null);
});
