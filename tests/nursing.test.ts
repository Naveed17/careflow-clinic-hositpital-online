import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ioBalance, pktAt, slotsForDay } from '../src/lib/nursing';

test('pktAt converts PKT hour to UTC', () => {
  assert.equal(pktAt('2026-11-29', 9).toISOString(), '2026-11-29T04:00:00.000Z');
});

test('TDS order started at 10:00 skips the 08:00 dose', () => {
  const order = { frequency: 'TDS' as const, startAt: pktAt('2026-11-29', 10), administrations: [] };
  const now = pktAt('2026-11-29', 14);
  const s = slotsForDay(order, '2026-11-29', now);
  assert.deepEqual(s.map((x) => x.state), ['due', 'upcoming']);
});

test('recorded doses are done / held; old unrecorded ones overdue', () => {
  const s8 = pktAt('2026-11-29', 8);
  const s14 = pktAt('2026-11-29', 14);
  const order = {
    frequency: 'TDS' as const,
    startAt: pktAt('2026-11-28', 8),
    administrations: [
      { at: s8, slotAt: s8, status: 'given' as const },
      { at: s14, slotAt: s14, status: 'refused' as const },
    ],
  };
  const s = slotsForDay(order, '2026-11-29', pktAt('2026-11-29', 22));
  assert.deepEqual(s.map((x) => x.state), ['done', 'held', 'overdue']);
});

test('stopped order has no later doses', () => {
  const order = { frequency: 'BD' as const, startAt: pktAt('2026-11-28', 9), stopAt: pktAt('2026-11-29', 12), administrations: [] };
  assert.equal(slotsForDay(order, '2026-11-29', pktAt('2026-11-29', 23)).length, 1);
});

test('intake / output balance', () => {
  assert.deepEqual(
    ioBalance([
      { direction: 'intake', amountMl: 1500 },
      { direction: 'output', amountMl: 900 },
      { direction: 'intake', amountMl: 500 },
    ]),
    { intake: 2000, output: 900, balance: 1100 },
  );
});
