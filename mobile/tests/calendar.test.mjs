import test from 'node:test';
import assert from 'node:assert/strict';
import { monthCells, dayOffset } from '../src/calendar.ts';
import { dayTime, localDay, localClock } from '../src/domain.ts';

test('calendar shows correct weekdays and all dates in six-week months', () => {
  const november = monthCells(2026, 10);
  assert.equal(november.length, 6);
  assert.equal(november[0][6], '2026-11-01');
  assert.equal(november[5][0], '2026-11-30');
  assert.equal(november.flat().filter(Boolean).length, 30);
  const february = monthCells(2028, 1);
  assert.equal(february.flat().filter(Boolean).length, 29);
  assert.ok(february.flat().includes('2028-02-29'));
});

test('dates and times follow device timezone across month and year boundaries', () => {
  const at = dayTime('2026-12-31', '23:30');
  assert.equal(localDay(at), '2026-12-31');
  assert.equal(localClock(at), '23:30');
  assert.equal(dayOffset(1, at), '2027-01-01');
  assert.ok(Number.isNaN(dayTime('2026-02-30', '12:00')));
});
