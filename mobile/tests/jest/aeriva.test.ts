import { describe, expect, test } from '@jest/globals';

declare global {
  // React Native global provided by Metro at runtime
  var __DEV__: boolean;
}

import {
  dayTime,
  localClock,
  localDay,
  minutes,
  newProfile,
  sessionError,
  toggle,
} from '../../src/domain';
import {
  courtSlotWindow,
  hasIntegrationUrl,
  isPoint,
  resetTokenFromLink,
} from '../../src/ApiService';
import {
  activityFromDraft,
  advance,
  applyCommand,
  applyFixes,
  canTrackSport,
  displayTime,
  distanceBetween,
  manualDistanceMetres,
  newDraft,
  performanceLabel,
} from '../../src/pivot/recordingModel';

describe('AERIVA domain rules (Jest)', () => {
  test('parses WIB day/clock strings and validates minutes', () => {
    const start = dayTime('2026-12-10', '06:30');
    expect(localDay(start)).toBe('2026-12-10');
    expect(localClock(start)).toBe('06:30');
    expect(minutes('06:30')).toBe(390);
    expect(minutes('invalid')).toBeNull();
  });

  test('newProfile initializes clean preferences and toggle updates lists immutably', () => {
    const profile = newProfile('Nanda');
    expect(profile.name).toBe('Nanda');
    expect(profile.sessions).toEqual([]);

    const added = toggle(['air'], 'heat');
    expect(added).toEqual(['air', 'heat']);
    expect(toggle(added, 'air')).toEqual(['heat']);
  });

  test('sessionError rejects invalid ranges and overlapping sessions', () => {
    const now = dayTime('2026-12-10', '12:00');
    const s1 = dayTime('2026-12-10', '07:00');
    const e1 = dayTime('2026-12-10', '08:00');
    const existing = [
      { id: 's-1', activity: 'Lari' as const, city: 'Bandung' as const, start: s1, end: e1, exposure: null },
    ];

    expect(sessionError(e1, s1, existing, undefined, now)).toBeTruthy();
    expect(sessionError(dayTime('2026-12-10', '07:30'), dayTime('2026-12-10', '08:30'), existing, undefined, now)).toBeTruthy();
    expect(sessionError(dayTime('2026-12-10', '08:00'), dayTime('2026-12-10', '09:00'), existing, undefined, now)).toBeNull();
  });
});

describe('AERIVA API service helpers (Jest)', () => {
  test('validates WGS84 coordinates and rejects out-of-range points', () => {
    expect(isPoint({ lat: -6.9175, lon: 107.6191 })).toBe(true);
    expect(isPoint({ lat: 95, lon: 107.6191 })).toBe(false);
    expect(isPoint({ lat: -6.9, lon: 200 })).toBe(false);
    expect(isPoint(null)).toBe(false);
  });

  test('extracts password reset token only from trusted AERIVA origin fragment', () => {
    const validToken = 'A'.repeat(43);
    expect(resetTokenFromLink(`https://apayapapaya.stei.site/api/v1/auth/reset#${validToken}`)).toBe(validToken);
    expect(resetTokenFromLink(`https://evil.example/api/v1/auth/reset#${validToken}`)).toBeNull();
    expect(resetTokenFromLink('https://apayapapaya.stei.site/api/v1/auth/reset#short')).toBeNull();
  });

  test('builds a 24-hour WIB CourtSlot window in UTC ISO and exposes integration origin', () => {
    const now = Date.parse('2026-12-10T05:00:00Z');
    const range = courtSlotWindow(0, now);
    expect(range.start).toBe('2026-12-09T17:00:00.000Z');
    expect(range.end).toBe('2026-12-10T17:00:00.000Z');
    expect(Date.parse(range.end) - Date.parse(range.start)).toBe(24 * 60 * 60 * 1000);
    expect(hasIntegrationUrl).toBe(true);
  });
});

describe('AERIVA recording engine (Jest)', () => {
  test('distinguishes GPS-trackable outdoor sports from indoor modes', () => {
    expect(canTrackSport('Road running')).toBe(true);
    expect(canTrackSport('Cycling')).toBe(true);
    expect(canTrackSport('Indoor running')).toBe(false);
  });

  test('parses explicit manual distances and rejects negative or non-numeric input', () => {
    expect(manualDistanceMetres('5.25')).toBe(5250);
    expect(manualDistanceMetres('4,5')).toBe(4500);
    expect(manualDistanceMetres('0')).toBe(0);
    expect(manualDistanceMetres('-2')).toBeNull();
    expect(manualDistanceMetres('abc')).toBeNull();
  });

  test('tracks active time separately from pause time and records laps cleanly', () => {
    const t0 = 1_700_000_000_000;
    let draft = newDraft('rec-1', 'Road running', 'gps', { wall: t0, tick: 0, run: 'r1' });
    draft = advance(draft, { wall: t0 + 60_000, tick: 60_000, run: 'r1' });
    expect(draft.activeMs).toBe(60_000);

    draft = applyCommand(draft, 'pause', { wall: t0 + 60_000, tick: 60_000, run: 'r1' });
    draft = advance(draft, { wall: t0 + 120_000, tick: 120_000, run: 'r1' });
    expect(draft.activeMs).toBe(60_000);

    draft = applyCommand(draft, 'resume', { wall: t0 + 120_000, tick: 120_000, run: 'r1' });
    draft = applyCommand(draft, 'lap', { wall: t0 + 150_000, tick: 150_000, run: 'r1' });
    expect(draft.laps).toHaveLength(1);
    expect(draft.activeMs).toBe(90_000);

    draft = applyCommand(draft, 'finish', { wall: t0 + 150_000, tick: 150_000, run: 'r1' });
    const saved = activityFromDraft(draft, 'Morning Run', false);
    expect(saved.title).toBe('Morning Run');
    expect(saved.activeMs).toBe(90_000);
    expect(displayTime(90_000)).toBe('01:30');
  });

  test('accepts accurate GPS fixes, rejects noisy fixes, and formats pace/speed', () => {
    const t0 = 1_700_000_000_000;
    const draft = newDraft('rec-2', 'Road running', 'gps', { wall: t0, tick: 0, run: 'r2' });
    const p1 = { at: t0 + 5_000, lat: -6.2185, lon: 106.8020, accuracy: 8 };
    const noisy = { at: t0 + 10_000, lat: -6.2250, lon: 106.8100, accuracy: 120 };
    const p2 = { at: t0 + 35_000, lat: -6.2194, lon: 106.8020, accuracy: 8 };

    const res = applyFixes(draft, [p1, noisy, p2], { wall: t0 + 35_000, tick: 35_000, run: 'r2' });
    expect(res.points).toHaveLength(2);
    expect(res.draft.metres).toBeGreaterThan(80);
    expect(distanceBetween(p1, p2)).toBeGreaterThan(80);
    expect(performanceLabel('Road running', 1000, 360_000)).toContain('6:00');
  });
});
