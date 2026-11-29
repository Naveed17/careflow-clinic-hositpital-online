/**
 * IPD rules (handover 6.7, section 8 rules 3, 4). Run: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { admissionBill, roomCharges } from '../src/lib/ipd';

// Pakistan time helpers: build instants from PKT wall clock.
const pk = (s: string) => new Date(`${s}+05:00`);

test('per24h: each started 24h is a day, min 1', () => {
  const stay = { rateType: 'daily' as const, rate: 3000, from: pk('2026-11-01T22:00:00'), to: pk('2026-11-02T10:00:00') };
  assert.equal(roomCharges([stay], 'per24h')[0].units, 1); // 12h → 1 day
  const stay2 = { ...stay, to: pk('2026-11-02T22:30:00') }; // 24h30m → 2 days
  assert.equal(roomCharges([stay2], 'per24h')[0].units, 2);
});

test('calendar: each date counts; 22:00 → next morning = 2 days', () => {
  const stay = { rateType: 'daily' as const, rate: 3000, from: pk('2026-11-01T22:00:00'), to: pk('2026-11-02T10:00:00') };
  const r = roomCharges([stay], 'calendar');
  assert.equal(r[0].units, 2);
  assert.equal(r[0].amount, 6000);
});

test('calendar: transfer day goes to the new bed', () => {
  const general = { wardName: 'General', rateType: 'daily' as const, rate: 2000, from: pk('2026-11-01T09:00:00'), to: pk('2026-11-03T15:00:00') };
  const priv = { wardName: 'Private', rateType: 'daily' as const, rate: 5000, from: pk('2026-11-03T15:00:00'), to: pk('2026-11-04T11:00:00') };
  const r = roomCharges([general, priv], 'calendar');
  assert.deepEqual(r.map((x) => [x.label, x.units]), [['General', 2], ['Private', 2]]); // Nov 1–2 general; Nov 3–4 private
  assert.equal(r.reduce((s, x) => s + x.amount, 0), 2 * 2000 + 2 * 5000);
});

test('per24h with transfer: each stay billed at its own rate', () => {
  const a = { rateType: 'daily' as const, rate: 2000, from: pk('2026-11-01T09:00:00'), to: pk('2026-11-02T12:00:00') }; // 27h → 2
  const b = { rateType: 'daily' as const, rate: 5000, from: pk('2026-11-02T12:00:00'), to: pk('2026-11-02T20:00:00') }; // 8h → 1
  const r = roomCharges([a, b], 'per24h');
  assert.deepEqual(r.map((x) => x.amount), [4000, 5000]);
});

test('hourly ward: each started hour, min 1', () => {
  const er = { rateType: 'hourly' as const, rate: 500, from: pk('2026-11-01T10:00:00'), to: pk('2026-11-01T12:10:00') };
  assert.equal(roomCharges([er], 'calendar')[0].units, 3);
  const quick = { ...er, to: pk('2026-11-01T10:05:00') };
  assert.equal(roomCharges([quick], 'per24h')[0].units, 1);
});

test('bill formula: gross − discount − paid = balance; refund due when negative', () => {
  const room = roomCharges([{ rateType: 'daily', rate: 3000, from: pk('2026-11-01T09:00:00'), to: pk('2026-11-02T09:00:00') }], 'per24h'); // 1 day
  const bill = admissionBill(
    {
      charges: [
        { kind: 'doctor_visit', price: 1500, discount: 0, refunds: [] },
        { kind: 'service', price: 800, discount: 100, refunds: [] },
        { kind: 'pharmacy', price: 2000, discount: 0, refunds: [{ amount: 500 }] },
        { kind: 'procedure', price: 20000, discount: 0, refunds: [] },
      ],
      payments: [
        { kind: 'advance', amount: 10000, method: 'cash' },
        { kind: 'deposit', amount: 5000, method: 'cash' },
        { kind: 'returned', amount: 1000, method: 'cash' },
      ],
      discount: 1200,
      payerType: 'cash',
    },
    room,
  );
  assert.equal(bill.gross, 3000 + 1500 + 700 + 1500 + 20000); // 26700
  assert.equal(bill.net, 25500);
  assert.equal(bill.paid, 14000);
  assert.equal(bill.balance, 11500);
  assert.equal(bill.patientDue, 11500);
});

test('govt card: patient pays 0, whole net owed by the scheme', () => {
  const bill = admissionBill(
    { charges: [{ kind: 'procedure', price: 30000, discount: 0, refunds: [] }], payments: [], discount: 0, payerType: 'govt_card' },
    [],
  );
  assert.equal(bill.schemeDue, 30000);
  assert.equal(bill.patientDue, 0);
  assert.equal(bill.balance, 0);
});
