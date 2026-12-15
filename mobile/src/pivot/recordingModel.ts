import type { SavedRouteAir } from './routeAir.ts';
import type { Coordinate } from './routeGeometry.ts';

export const sports = ['Road running', 'Trail running', 'Cycling', 'Brisk walking', 'Hiking', 'Indoor running',
  'Indoor cycling', 'Swimming', 'Basketball', 'Futsal', 'Tennis', 'Badminton', 'Other sport'] as const;
export type Sport = typeof sports[number];
export type Mode = 'gps' | 'duration';
export type Clock = { wall: number; tick: number; run: string };
export type Fix = { at: number; lat: number; lon: number; accuracy: number | null; altitude?: number | null };
export type Point = Fix & { segment: number; metres: number; movingMs: number };
export type SensorSample = { at: number; bpm?: number; cadence?: number; watts?: number };
export type Intervals = { workMs: number; restMs: number; repeats: number };
type Marker = { metres: number; movingMs: number; activeMs: number };
export type ForecastSnapshot = {
  area: string; generatedAt: string; forHour: string; aq: number | null; pm25: number | null;
  heat: number | null; uv: number | null; rainChance: number | null;
};
export type RecordingOutlook = {
  area: string; generatedAt?: string; publicPoint?: Coordinate;
  hours: { at: string; aq: number | null; heat: number | null; rain: number | null }[];
};
export type Draft = {
  id: string; sport: Sport; mode: Mode; phase: 'running' | 'paused' | 'interrupted' | 'review';
  startedAt: number; endedAt?: number; clock: Clock; gpsFrom: number;
  elapsedMs: number; activeMs: number; movingMs: number; metres: number;
  segment: number; gaps: number; lastFix?: Point; lastSignalAt?: number;
  stationaryAt?: number; autoPause: boolean; autoPaused: boolean;
  laps: Marker[]; splits: Marker[]; planId?: string; routeId?: string; forecast?: ForecastSnapshot; intervals?: Intervals;
  outlook?: RecordingOutlook;
};
export type SavedActivity = {
  id: string; title: string; sport: string; source: 'gps' | 'duration' | 'manual' | 'legacy' | 'imported';
  startedAt: number; endedAt: number; elapsedMs: number; activeMs: number; movingMs: number;
  metres: number; gaps: number; laps: Marker[]; splits: Marker[]; planId?: string; routeId?: string; forecast?: ForecastSnapshot; area?: string;
  checkIn?: { rating: string; tags: string[]; note?: string };
  routeAir?: SavedRouteAir;
  importFormat?: 'gpx' | 'tcx' | 'fit'; intervals?: Intervals;
};

export const noSignalMs = 30_000;
export const canTrackSport = (sport: Sport) => sports.slice(0, 5).includes(sport);

export function manualDistanceMetres(input: string) {
  const text = input.trim().replace(',', '.');
  if (!text) return 0;
  if (!/^\d{1,4}(?:\.\d{1,3})?$/.test(text)) return null;
  const metres = Math.round(Number(text) * 1000);
  return metres <= 1_000_000 ? metres : null;
}

export function newDraft(id: string, sport: Sport, mode: Mode, clock: Clock,
  options: { autoPause?: boolean; planId?: string; routeId?: string; forecast?: ForecastSnapshot; intervals?: Intervals; outlook?: RecordingOutlook } = {}): Draft {
  if (mode === 'gps' && !canTrackSport(sport)) throw new Error('GPS mode is not supported for this sport.');
  return { id, sport, mode, phase: 'running', startedAt: clock.wall, clock, gpsFrom: clock.wall,
    elapsedMs: 0, activeMs: 0, movingMs: 0, metres: 0, segment: 0, gaps: 0,
    autoPause: mode === 'gps' && Boolean(options.autoPause), autoPaused: false, laps: [], splits: [],
    planId: options.planId, routeId: options.routeId, forecast: options.forecast, intervals: options.intervals, outlook: options.outlook };
}

export function nextRecordingHours(outlook: RecordingOutlook | undefined, now: number) {
  const horizon = now + 5 * 3_600_000;
  return (outlook?.hours ?? []).filter(hour => {
    const at = Date.parse(hour.at);
    return at > now && at <= horizon && [hour.aq, hour.heat, hour.rain].some(value => value != null);
  }).slice(0, 5);
}

export function recordingSplitTimes(splits: Draft['splits']) {
  return splits.map((split, index) => split.movingMs - (splits[index - 1]?.movingMs ?? 0));
}

function breakTrace(draft: Draft): Draft {
  return { ...draft, segment: draft.segment + 1, gaps: draft.gaps + Number(draft.mode === 'gps'), lastFix: undefined,
    lastSignalAt: undefined, stationaryAt: undefined, autoPaused: false };
}

export function advance(draft: Draft, now: Clock): Draft {
  if (draft.phase !== 'running' && draft.phase !== 'paused') return draft;
  if (now.run !== draft.clock.run) {
    return { ...breakTrace(draft), phase: 'interrupted', endedAt: Math.max(draft.startedAt, draft.clock.wall) };
  }
  if (now.tick <= draft.clock.tick) return draft;
  const delta = now.tick - draft.clock.tick;
  // A quiet point stops being evidence for auto-pause when its signal goes stale.
  const uncounted = draft.autoPaused
    ? Math.max(0, Math.min(delta, (draft.lastSignalAt ?? draft.clock.wall) + noSignalMs - draft.clock.wall)) : 0;
  return { ...draft, clock: now, elapsedMs: draft.elapsedMs + delta,
    activeMs: draft.activeMs + (draft.phase === 'running' ? delta - uncounted : 0) };
}

export function applyCommand(draft: Draft, command: 'pause' | 'resume' | 'keep' | 'finish' | 'duration' | 'lap', now: Clock) {
  const current = advance(draft, now);
  if (command === 'lap' && current.phase === 'running') {
    return { ...current, laps: [...current.laps, { metres: current.metres, movingMs: current.movingMs, activeMs: current.activeMs }] };
  }
  if (command === 'pause' && current.phase === 'running') {
    return { ...current, phase: 'paused' as const, segment: current.segment + 1,
      lastFix: undefined, lastSignalAt: undefined, stationaryAt: undefined, autoPaused: false };
  }
  if (command === 'keep' && (current.phase === 'running' || current.phase === 'paused')) {
    return { ...breakTrace(current), phase: 'interrupted' as const, endedAt: Math.max(current.startedAt, now.wall) };
  }
  if (command === 'finish' && current.phase !== 'review') {
    return { ...current, phase: 'review' as const, endedAt: current.endedAt ?? Math.max(current.startedAt, now.wall) };
  }
  if (command === 'resume' && (current.phase === 'paused' || current.phase === 'interrupted')) {
    return { ...current, phase: 'running' as const, clock: now, gpsFrom: now.wall, endedAt: undefined };
  }
  if (command === 'duration' && current.phase !== 'review' && current.mode === 'gps') {
    return { ...breakTrace(current), mode: 'duration' as const, autoPause: false };
  }
  return current;
}

const degree = Math.PI / 180;
export function distanceBetween(a: Pick<Fix, 'lat' | 'lon'>, b: Pick<Fix, 'lat' | 'lon'>) {
  const half = Math.sin((b.lat - a.lat) * degree / 2) ** 2
    + Math.cos(a.lat * degree) * Math.cos(b.lat * degree) * Math.sin((b.lon - a.lon) * degree / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, half))));
}

export function recentMovementHeading(points: readonly Point[], now: number) {
  const previous = points.at(-2);
  const current = points.at(-1);
  if (!previous || !current || previous.segment !== current.segment ||
    now - current.at > 12_000 || current.at - previous.at > 12_000) return undefined;
  const north = previous.lat * degree;
  const targetNorth = current.lat * degree;
  const east = (current.lon - previous.lon) * degree;
  const y = Math.sin(east) * Math.cos(targetNorth);
  const x = Math.cos(north) * Math.sin(targetNorth) - Math.sin(north) * Math.cos(targetNorth) * Math.cos(east);
  if (x === 0 && y === 0) return undefined;
  return (Math.atan2(y, x) / degree + 360) % 360;
}

export function applyFixes(draft: Draft, fixes: readonly Fix[], now: Clock) {
  let next = advance(draft, now);
  const points: Point[] = [];
  if (next.phase !== 'running' || next.mode !== 'gps') return { draft: next, points };
  for (const fix of [...fixes].sort((a, b) => a.at - b.at)) {
    if (!Number.isFinite(fix.at) || fix.at < next.gpsFrom || fix.at > now.wall + 5_000 ||
        (next.lastSignalAt !== undefined && fix.at <= next.lastSignalAt)) continue;
    if (!Number.isFinite(fix.lat) || Math.abs(fix.lat) > 90 || !Number.isFinite(fix.lon) || Math.abs(fix.lon) > 180 ||
        fix.accuracy == null || !Number.isFinite(fix.accuracy) || fix.accuracy < 0 || fix.accuracy > 45) continue;
    if (next.lastSignalAt !== undefined && fix.at - next.lastSignalAt > noSignalMs) next = breakTrace(next);
    const last = next.lastFix;
    const delta = last ? distanceBetween(last, fix) : 0;
    const signalMs = next.lastSignalAt === undefined ? 0 : fix.at - next.lastSignalAt;
    const maxSpeed = next.sport === 'Cycling' ? 35 : 15;
    if (last && (delta / Math.max(1, fix.at - last.at)) * 1000 > maxSpeed) continue;
    const jitter = Math.max(4, Math.min(12, ((last?.accuracy ?? 0) + fix.accuracy) / 4));
    if (last && delta < jitter) {
      const stationaryAt = next.stationaryAt ?? fix.at;
      next = { ...next, stationaryAt, lastSignalAt: fix.at, autoPaused: next.autoPause && fix.at - stationaryAt >= 15_000 };
      continue;
    }
    const metres = next.metres + delta;
    const movingMs = Math.min(next.activeMs, next.movingMs + (last ? Math.min(signalMs, noSignalMs) : 0));
    const splits = [...next.splits];
    for (let boundary = (splits.length + 1) * 1000; delta > 0 && metres >= boundary; boundary += 1000) {
      const fraction = (boundary - next.metres) / delta;
      splits.push({ metres: boundary, movingMs: next.movingMs + (movingMs - next.movingMs) * fraction, activeMs: next.activeMs });
    }
    const point: Point = { at: fix.at, lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy,
      altitude: Number.isFinite(fix.altitude) ? fix.altitude : null, segment: next.segment, metres, movingMs };
    points.push(point);
    next = { ...next, metres, movingMs, splits, lastFix: point, lastSignalAt: fix.at, stationaryAt: undefined, autoPaused: false };
  }
  return { draft: next, points };
}

export function activityFromDraft(draft: Draft, title: string, hasPoints: boolean): SavedActivity {
  if (draft.phase !== 'review' || draft.endedAt === undefined || draft.activeMs < 1000) {
    throw new Error('Record at least one second before saving.');
  }
  const value = title.trim();
  if (!value || value.length > 100) throw new Error('Enter a title with 1–100 characters.');
  return { id: draft.id, title: value, sport: draft.sport, source: hasPoints ? 'gps' : 'duration',
    startedAt: draft.startedAt, endedAt: draft.endedAt, elapsedMs: draft.elapsedMs, activeMs: draft.activeMs,
    movingMs: draft.movingMs, metres: draft.metres, gaps: draft.gaps, laps: draft.laps, splits: draft.splits,
    ...(draft.planId ? { planId: draft.planId } : {}), ...(draft.routeId ? { routeId: draft.routeId } : {}),
    ...(draft.forecast ? { forecast: draft.forecast } : {}), ...(draft.intervals ? { intervals: draft.intervals } : {}) };
}

export function displayTime(milliseconds: number) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const mm = Math.floor(total / 60) % 60, ss = total % 60, hh = Math.floor(total / 3600);
  return (hh ? `${hh}:` : '') + `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function performanceLabel(sport: string, metres: number, movingMs: number) {
  if (metres < 20 || movingMs < 1000) return '—';
  if (sport === 'Cycling') return `${(metres * 3600 / movingMs).toFixed(1)} km/h`;
  return `${displayTime(movingMs * 1000 / metres)} /km`;
}
