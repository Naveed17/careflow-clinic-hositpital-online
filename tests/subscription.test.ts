import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodLines, renewedEnd, subscriptionInvoiceNo } from '../src/lib/subscription';

test('6 months = monthly × 5, annual = × 10', () => {
  assert.equal(periodLines({ standardAmount: 5000, billingDuration: 'monthly' }).total, 5000);
  assert.equal(periodLines({ standardAmount: 5000, billingDuration: 'six_months' }).total, 25000);
  assert.equal(periodLines({ standardAmount: 5000, billingDuration: 'annual' }).total, 50000);
});

test('add-ons go in before the multiplier; discount is monthly', () => {
  const r = periodLines({ standardAmount: 5000, addOns: [{ label: 'Pharmacy', monthly: 1000 }], monthlyDiscount: 500, billingDuration: 'six_months' });
  assert.equal(r.total, (5000 + 1000 - 500) * 5);
});

test('custom amount wins', () => {
  const r = periodLines({ standardAmount: 5000, addOns: [{ label: 'X', monthly: 1000 }], customAmount: 12000, billingDuration: 'annual' });
  assert.equal(r.total, 12000);
  assert.equal(r.lines.length, 1);
});

test('renewal extends from the later of today and end date', () => {
  const now = new Date('2026-11-29T00:00:00Z');
  assert.equal(renewedEnd(new Date('2026-12-15T00:00:00Z'), 'monthly', now).to.toISOString().slice(0, 10), '2027-01-15');
  assert.equal(renewedEnd(new Date('2026-10-01T00:00:00Z'), 'six_months', now).to.toISOString().slice(0, 10), '2027-05-29');
  assert.equal(subscriptionInvoiceNo(7), 'CF-INV-0007');
});
