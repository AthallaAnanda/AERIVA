import test from 'node:test';
import assert from 'node:assert/strict';
import { dayTime, defaults, newProfile } from '../src/domain.ts';
import { alertNames, alertSchedule } from '../src/design/alertSchedule.ts';

test('reminders stay within WIB quiet hours, avoid duplicates and never invent a rain forecast', () => {
  const day = '2026-12-09';
  const time = value => dayTime(day, value);
  const profile = {
    ...newProfile('Test'), notifications: alertNames, briefAt: '07:00', quietStart: '22:00', quietEnd: '06:00',
    preferences: { ...defaults, departStart: '05:45', departEnd: '06:15', returnStart: '17:00', returnEnd: '19:00' },
  };
  const wet = start => ({ start: new Date(time(start)).toISOString(), values: { rainChance: 70 }, levels: { rain: 0 } });
  const plans = ['08:00', '12:00', '22:40'].map(value => ({ start: time(value) }));
  const results = alertSchedule(profile, { periods: [wet('05:00'), wet('17:00')] }, plans, time('05:00'));
  const today = results.filter(item => item.id.endsWith(day));
  assert.deepEqual(today.map(row => [row.title, row.at]), [
    ['Daily brief', time('07:00')], ['Rain heads-up', time('16:45')], ['Best time reminder', time('07:45')],
  ]);
  assert.equal(alertSchedule(profile, undefined, plans, time('05:00')).some(item => item.title === 'Rain heads-up'), false);
  assert.equal(alertSchedule({ ...profile, notifications: [] }, undefined, plans, time('05:00')).length, 0);
});
