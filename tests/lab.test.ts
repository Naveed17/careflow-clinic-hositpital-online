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
