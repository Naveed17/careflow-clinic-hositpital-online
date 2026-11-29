import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agingBucket, claimOutstanding, coPayOf, panelPrice } from '../src/lib/payers';
import { tokenTotals } from '../src/lib/opd';
import { admissionBill, packageRoomValue } from '../src/lib/ipd';

test('panel price: rate card first, else discount', () => {
  const payer = { rateCard: [{ serviceId: 'cbc', price: 600 }], discountPercent: 10 };
  assert.equal(panelPrice(800, 'cbc', payer), 600);
  assert.equal(panelPrice(1000, 'xray', payer), 900);
  assert.equal(coPayOf(900, 20), 180);
});

test('OPD split payer: patient pays the co-pay, panel the rest', () => {
  const t = tokenTotals({
    status: 'waiting',
    charges: [{ price: 1000, discount: 0, payerShare: 'scheme', coPay: 200, refunds: [] }],
    payments: [{ amount: 200, method: 'cash' }],
  });
  assert.equal(t.patientNet, 200);
  assert.equal(t.schemeDue, 800);
  assert.equal(t.due, 0);
});

test('IPD panel co-pay and package', () => {
  const room = [{ label: 'General', units: 3, unitName: 'day' as const, rate: 2000, amount: 6000 }];
  assert.equal(packageRoomValue(room, 2), 4000);
  const bill = admissionBill(
    {
      charges: [
        { kind: 'procedure', price: 50000, discount: 0, refunds: [], packageId: 'p' }, // covered
        { kind: 'pharmacy', price: 3000, discount: 0, refunds: [] }, // extra
      ],
      payments: [{ kind: 'advance', amount: 5000, method: 'cash' }],
      discount: 0,
      payerType: 'panel',
      coPayPercent: 10,
      package: { name: 'C-section', price: 60000, roomDays: 2 },
    },
    room,
  );
  // 60000 package + 2000 (3rd day) + 3000 medicines = 65000; patient 10% = 6500; panel 58500.
  assert.equal(bill.gross, 65000);
  assert.equal(bill.patientShare, 6500);
  assert.equal(bill.schemeDue, 58500);
  assert.equal(bill.balance, 1500);
});

test('claim outstanding and aging', () => {
  assert.equal(claimOutstanding({ status: 'submitted', amount: 10000 }), 10000);
  assert.equal(claimOutstanding({ status: 'partly_approved', amount: 10000, approvedAmount: 8000, paidAmount: 3000 }), 5000);
  assert.equal(claimOutstanding({ status: 'rejected', amount: 10000 }), 0);
  assert.equal(agingBucket(45), '31-60');
  assert.equal(agingBucket(120), '90+');
});
