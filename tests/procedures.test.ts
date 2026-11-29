import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextDialyzerUse, procedureLines, weekdayOf } from '../src/lib/procedures';

test('completed OT bills surgeon, paid team members and implants', () => {
  const lines = procedureLines(
    {
      name: 'Lap. cholecystectomy',
      unit: 'ot',
      surgeonId: 's1',
      charge: 40000,
      team: [
        { role: 'anaesthetist', doctorId: 'a1', name: 'Dr. Ali', fee: 8000 },
        { role: 'scrub_nurse', name: 'Sana', fee: 0 },
      ],
      implants: [{ name: 'Clip applier', quantity: 2, price: 1500, lot: 'L22' }],
    },
    'admission',
  );
  assert.deepEqual(
    lines.map((l) => [l.kind, l.doctorId ?? null, l.price]),
    [
      ['procedure', 's1', 40000],
      ['procedure', 'a1', 8000],
      ['other', null, 3000],
    ],
  );
  assert.match(lines[2].label, /×2 \(Lot L22\)/);
});

test('on a token every line is a procedure line', () => {
  const lines = procedureLines({ name: 'Mole excision', unit: 'derm', surgeonId: 'd', charge: 3000, team: [], implants: [{ name: 'Suture kit', price: 500 }] }, 'token');
  assert.deepEqual(lines.map((l) => l.kind), ['procedure', 'procedure']);
  assert.equal(lines[0].label, 'Derm: Mole excision');
});

test('dialyzer reuse count and limit', () => {
  assert.deepEqual(nextDialyzerUse(null, false, 6), { use: 1, mustChange: false });
  assert.deepEqual(nextDialyzerUse(3, true, 6), { use: 4, mustChange: false });
  assert.deepEqual(nextDialyzerUse(6, true, 6), { use: 7, mustChange: true });
  assert.deepEqual(nextDialyzerUse(6, false, 6), { use: 1, mustChange: false });
  assert.equal(weekdayOf('2026-11-30'), 1); // Monday
});
