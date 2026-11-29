import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayFromPunches, latesToUnpaidDays, overtimePay, parsePunchLog } from '../src/lib/biometric';

test('parses common device export formats, skips headers, de-duplicates', () => {
  const { punches, skipped } = parsePunchLog(
    ['No.\tDateTime', '101\t2026-11-29 08:04:12', '101,29/11/2026 14:35', '"102" 2026/11/29 7:58', '101\t2026-11-29 08:04:12', 'garbage line'].join('\n'),
  );
  assert.equal(skipped, 2);
  assert.deepEqual(punches, [
    { deviceUserId: '101', at: '2026-11-29T08:04' },
    { deviceUserId: '101', at: '2026-11-29T14:35' },
    { deviceUserId: '102', at: '2026-11-29T07:58' },
  ]);
});

const P = (at: string) => ({ deviceUserId: '1', at });

test('on time, late, half day, absent', () => {
  const ok = dayFromPunches([P('2026-11-29T07:55'), P('2026-11-29T14:05')], '2026-11-29', 'morning');
  assert.equal(ok.status, 'present');
  assert.equal(ok.overtimeMinutes, 5);
  const late = dayFromPunches([P('2026-11-29T08:40'), P('2026-11-29T14:00')], '2026-11-29', 'morning');
  assert.equal(late.status, 'late');
  assert.equal(late.lateMinutes, 40);
  const grace = dayFromPunches([P('2026-11-29T08:10'), P('2026-11-29T14:00')], '2026-11-29', 'morning');
  assert.equal(grace.status, 'present');
  const half = dayFromPunches([P('2026-11-29T08:00'), P('2026-11-29T10:00')], '2026-11-29', 'morning');
  assert.equal(half.status, 'half_day');
  assert.equal(dayFromPunches([], '2026-11-29', 'morning').status, 'absent');
});

test('night duty crosses midnight, overtime counted after 08:00', () => {
  const r = dayFromPunches([P('2026-11-29T19:58'), P('2026-11-30T09:30')], '2026-11-29', 'night');
  assert.equal(r.status, 'present');
  assert.equal(r.timeIn, '19:58');
  assert.equal(r.timeOut, '09:30');
  assert.equal(r.overtimeMinutes, 90);
});

test('lates to days and overtime pay', () => {
  assert.equal(latesToUnpaidDays(7, 3), 2);
  assert.equal(latesToUnpaidDays(7, 0), 0);
  assert.equal(overtimePay(90, 200), 300);
});
