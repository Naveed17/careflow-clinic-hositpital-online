import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flagFor, isCritical, rangeFor, turnaroundMinutes, type LabParameter } from '../src/lib/lab';
import { guessNarrativeType } from '../src/lib/labNarrative';

const hb: LabParameter = {
  key: 'hb',
  name: 'Haemoglobin',
  input: 'number',
  ranges: { male: { low: 13, high: 17 }, female: { low: 12, high: 15 }, child: { low: 11, high: 14 } },
  critical: { low: 7, high: 20 },
};

test('age / gender specific range', () => {
  assert.deepEqual(rangeFor(hb, { gender: 'male', age: 30, ageUnit: 'years' }), { low: 13, high: 17 });
  assert.deepEqual(rangeFor(hb, { gender: 'female', age: 30, ageUnit: 'years' }), { low: 12, high: 15 });
  assert.deepEqual(rangeFor(hb, { gender: 'male', age: 6, ageUnit: 'years' }), { low: 11, high: 14 });
  assert.equal(flagFor(hb, '12.5', rangeFor(hb, { gender: 'male', age: 30 })), 'L');
});

test('critical only beyond panic limits', () => {
  assert.equal(isCritical(hb, '6.2'), true);
  assert.equal(isCritical(hb, '21'), true);
  assert.equal(isCritical(hb, '9'), false);
  assert.equal(isCritical(hb, ''), false);
  assert.equal(isCritical({ input: 'number' }, '1'), false);
});

test('turnaround minutes', () => {
  assert.equal(turnaroundMinutes({ createdAt: '2026-11-29T05:00:00Z', reportedAt: '2026-11-29T06:30:00Z' }), 90);
  assert.equal(turnaroundMinutes({ createdAt: '2026-11-29T05:00:00Z' }), null);
});

test('narrative template guess', () => {
  assert.equal(guessNarrativeType('X-Ray Chest PA'), 'xray');
  assert.equal(guessNarrativeType('Echocardiography'), 'echo');
  assert.equal(guessNarrativeType('ECG 12 lead'), 'ecg');
  assert.equal(guessNarrativeType('USG Abdomen'), 'usg');
  assert.equal(guessNarrativeType('CTG'), 'ctg');
});

test('age bands win over plain ranges (ESR, newborn calcium)', () => {
  const esr: LabParameter = {
    key: 'esr',
    name: 'ESR',
    input: 'number',
    ranges: { all: { low: 0, high: 15 } },
    bands: [
      { label: 'Children', ageTo: 12, ageUnit: 'years', low: 0, high: 10 },
      { label: 'Men under 50', gender: 'male', ageTo: 50, ageUnit: 'years', low: 0, high: 15 },
      { label: 'Men over 50', gender: 'male', ageFrom: 50, ageUnit: 'years', low: 0, high: 20 },
      { label: 'Women under 50', gender: 'female', ageTo: 50, ageUnit: 'years', low: 0, high: 20 },
      { label: 'Women over 50', gender: 'female', ageFrom: 50, ageUnit: 'years', low: 0, high: 30 },
    ],
  };
  assert.deepEqual(rangeFor(esr, { gender: 'female', age: 60, ageUnit: 'years' }), { low: 0, high: 30 });
  assert.deepEqual(rangeFor(esr, { gender: 'male', age: 50, ageUnit: 'years' }), { low: 0, high: 20 });
  assert.deepEqual(rangeFor(esr, { gender: 'male', age: 49, ageUnit: 'years' }), { low: 0, high: 15 });
  assert.deepEqual(rangeFor(esr, { gender: 'female', age: 8, ageUnit: 'months' }), { low: 0, high: 10 });
  // Age unknown: bands with ages are skipped, plain range used.
  assert.deepEqual(rangeFor(esr, { gender: 'female' }), { low: 0, high: 15 });

  const ca: LabParameter = {
    key: 'ca',
    name: 'Calcium',
    input: 'number',
    ranges: { all: { low: 8.5, high: 10.5 } },
    bands: [
      { ageTo: 3, ageUnit: 'days', low: 7, high: 12 },
      { ageFrom: 3, ageTo: 7, ageUnit: 'days', low: 8, high: 11 },
    ],
  };
  assert.deepEqual(rangeFor(ca, { age: 2, ageUnit: 'days' }), { low: 7, high: 12 });
  assert.deepEqual(rangeFor(ca, { age: 3, ageUnit: 'days' }), { low: 8, high: 11 });
  assert.deepEqual(rangeFor(ca, { age: 30, ageUnit: 'years' }), { low: 8.5, high: 10.5 });
});

test('headings never flag; "< 0.5" style values still flag', () => {
  const h: LabParameter = { key: 'h', name: 'PHYSICAL', input: 'heading', ranges: {} };
  assert.equal(flagFor(h, 'x', null), '');
  const p: LabParameter = { key: 'x', name: 'X', input: 'number', ranges: {} };
  assert.equal(flagFor(p, '> 300', { low: 0, high: 200 }), 'H');
});

test('full catalogue: unique keys, parameter keys unique per test, prices set', async () => {
  const { FULL_LAB_CATALOG } = await import('../src/lib/labCatalogFull');
  const keys = new Set<string>();
  for (const t of FULL_LAB_CATALOG) {
    assert.ok(!keys.has(t.key), `duplicate test ${t.key}`);
    keys.add(t.key);
    assert.ok(t.price > 0, `${t.key} has no price`);
    const pk = new Set<string>();
    for (const p of t.params) {
      assert.ok(!pk.has(p.key), `${t.key}: duplicate parameter ${p.key}`);
      pk.add(p.key);
    }
  }
});
