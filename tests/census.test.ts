import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alos, occupancyPct, occupiedBedDays } from '../src/lib/census';

const start = new Date('2026-11-01T00:00:00Z');
const end = new Date('2026-11-11T00:00:00Z'); // 10 days
const now = new Date('2026-12-01T00:00:00Z');

test('bed-days are clipped to the period', () => {
  const m = occupiedBedDays(
    [
      { wardId: 'g', from: '2026-10-30T00:00:00Z', to: '2026-11-03T00:00:00Z' }, // 2 days inside
      { wardId: 'g', from: '2026-11-05T00:00:00Z', to: null }, // open: 6 days to period end
      { wardId: 'p', from: '2026-11-02T12:00:00Z', to: '2026-11-03T00:00:00Z' }, // half a day
    ],
    start,
    end,
    now,
  );
  assert.equal(m.get('g'), 8);
  assert.equal(m.get('p'), 0.5);
});

test('occupancy % and ALOS', () => {
  assert.equal(occupancyPct(8, 4, start, end, now), 20); // 8 / (4 × 10)
  assert.equal(occupancyPct(5, 0, start, end, now), 0);
  assert.equal(alos([{ admittedAt: '2026-11-01T00:00:00Z', dischargedAt: '2026-11-04T00:00:00Z' }, { admittedAt: '2026-11-01T00:00:00Z', dischargedAt: '2026-11-02T00:00:00Z' }]), 2);
  assert.equal(alos([]), null);
});
