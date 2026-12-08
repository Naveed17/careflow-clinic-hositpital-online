import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveModules, effectivePermissions } from '../src/lib/access';

test('receptionist refund limit, owner unlimited', () => {
  assert.equal(effectivePermissions({ role: 'receptionist' }).maxRefundAmount, 5000);
  assert.equal(effectivePermissions({ role: 'owner' }).maxRefundAmount, 0);
  assert.equal(effectivePermissions({ role: 'receptionist', permissions: { maxRefundAmount: 2000 } }).maxRefundAmount, 2000);
  // Trusted roles ignore stored limits.
  assert.equal(effectivePermissions({ role: 'manager', permissions: { maxRefundAmount: 10 } }).maxRefundAmount, 0);
});

test('delete is off by default except for trusted roles', () => {
  assert.equal(effectivePermissions({ role: 'pharmacist' }).canDelete, false);
  assert.equal(effectivePermissions({ role: 'owner' }).canDelete, true);
});

test('new roles get their screens', () => {
  const hospital = { type: 'hospital' as const, settings: { manualPrescription: false } };
  assert.ok(effectiveModules({ role: 'procedure_coordinator' }, hospital).includes('ot'));
  // X-Ray staff get the X-Ray screen (own queue + tokens); Lab only when X-Ray is switched off.
  assert.ok(effectiveModules({ role: 'radiology_tech' }, hospital).includes('xray'));
  assert.ok(!effectiveModules({ role: 'radiology_tech' }, hospital).includes('lab'));
  const noXray = { type: 'hospital' as const, settings: { manualPrescription: false, disabledModules: ['xray' as const] } };
  assert.ok(effectiveModules({ role: 'radiology_tech' }, noXray).includes('lab'));
  assert.ok(effectiveModules({ role: 'medical_officer' }, hospital).includes('admissions'));
  assert.ok(!effectiveModules({ role: 'radiology_tech' }, hospital).includes('pharmacy'));
});
