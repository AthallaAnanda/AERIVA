import test from 'node:test';
import assert from 'node:assert/strict';
import { getOutlook, time, validateSignIn } from '../src/ApiService.ts';
import { dayTime, pattern, sessionError, summarizeSession } from '../src/domain.ts';

test('reports the first invalid sign-in field', () => {
  assert.equal(validateSignIn('user', '12345678').field, 'email');
  assert.equal(validateSignIn('user@example.org', '123').field, 'password');
  assert.equal(validateSignIn(' user@example.org ', '12345678'), null);
});

test('provides a 48-hour outlook across midnight and separate city data', async () => {
  const now = dayTime('2026-11-22', '07:00');
  const { hours } = await getOutlook('Bandung', now);
  assert.equal(hours.length, 48);
  assert.equal(hours[0].hour, 7);
  assert.equal(hours[17].hour, 0);
  assert.equal(hours.at(-1).at - hours[0].at, 47 * 3600000);
  assert.notEqual((await getOutlook('Jakarta', now)).hours[0].temperature, hours[0].temperature);
  assert.equal(time(7), '07.00');
});

test('calculates partial-hour exposure and rejects incomplete samples', async () => {
  const hour = dayTime('2026-11-22', '08:00');
  const { hours } = await getOutlook('Bandung', hour);
  assert.deepEqual(summarizeSession(hour + 1800000, hour + 5400000, hours).exposure, [3, 0, 0]);
  assert.equal(summarizeSession(hour + 1800000, hour + 5400000, hours.slice(0, 1)), null);
});

test('rejects overlapping and invalid sessions, permits adjacent edits', () => {
  const start = dayTime('2026-11-22', '08:00');
  const end = dayTime('2026-11-22', '09:00');
  const now = end + 7200000;
  assert.match(sessionError(start, end, [{ id: 'one', start, end }], undefined, now), /tumpang/);
  assert.equal(sessionError(start, end, [{ id: 'one', start, end }], 'one', now), null);
  assert.equal(sessionError(end, end + 60000, [{ id: 'one', start, end }], undefined, now), null);
  assert.ok(Number.isNaN(dayTime('2026-02-30', '08:00')));
});

test('requires 14 check-ins and both comparison groups before reporting a pattern', () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({
    checkIn: { rating: i < 7 ? 'Kurang nyaman' : 'Nyaman', levels: { air: 0, heat: i < 7 ? 2 : 0, uv: 0, rain: 0 } },
  }));
  assert.deepEqual(pattern(rows.slice(0, 13)), []);
  assert.deepEqual(pattern(rows), [{ factor: 'heat', highCount: 7, highTotal: 7, lowCount: 0, lowTotal: 7, difference: 1 }]);
  assert.deepEqual(pattern([...rows.slice(0, 7), ...rows.slice(0, 7)]), []);
});
