import type { Point, SavedActivity } from './recordingModel.ts';
import { wrapLon } from './routeGeometry.ts';

const step = 2 / 5;
const blockMs = 3 * 3600_000;
const maximumGapMs = 30_000;
export const routeAirCoverage = 0.75;
export type SavedRouteAir = ReturnType<typeof summarizeRouteAir> & { checkedAt: string };
export type AirCell = { row: number; col: number; at: number };
export type AirReading = AirCell & { aq: number | null; pm25: number | null };
type Block = AirCell & { ms: number; splits: Map<number, number> };
export const cellKey = ({ row, col, at }: AirCell) => `${at}:${row}:${col}`;
const cut = (value: number, size: number) => Math.floor(value / size);
const valueAt = (a: number, b: number, u: number) => a + (b - a) * u;

export function routeAirPlan(points: readonly Point[], activity: Pick<SavedActivity, 'startedAt' | 'endedAt' | 'elapsedMs' | 'splits'>) {
  const blocks = new Map<string, Block>();
  const splitTime = new Map<number, number>();
  const broken = new Set<number>();
  let tracedMs = 0;
  let until = activity.startedAt;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dt = b.at - a.at;
    const from = Math.max(a.at, until), to = Math.min(b.at, activity.endedAt);
    if (a.segment !== b.segment || dt <= 0 || dt > maximumGapMs || b.metres < a.metres) {
      broken.add(cut(a.metres, 1000));
      continue;
    }
    if (to <= from) continue;
    if (a.at < until && until > activity.startedAt) broken.add(cut(a.metres, 1000));
    until = to;
    const left = (from - a.at) / dt, right = (to - a.at) / dt;
    const cuts = [left, right];
    const separate = (start: number, end: number, size: number) => {
      if (start === end) return;
      const min = Math.min(valueAt(start, end, left), valueAt(start, end, right));
      const max = Math.max(valueAt(start, end, left), valueAt(start, end, right));
      for (let edge = (cut(min, size) + 1) * size; edge < max; edge += size) {
        const u = (edge - start) / (end - start);
        if (u > left && u < right) cuts.push(u);
      }
    };
    const continuousLon = a.lon + wrapLon(b.lon - a.lon);
    separate(a.lat + 90 + step / 2, b.lat + 90 + step / 2, step);
    separate(a.lon + 180 + step / 2, continuousLon + 180 + step / 2, step);
    separate(a.at, b.at, blockMs);
    separate(a.metres, b.metres, 1000);
    cuts.sort((x, y) => x - y);
    for (let j = 1; j < cuts.length; j++) {
      const ms = (cuts[j] - cuts[j - 1]) * dt;
      if (ms <= 1e-6) continue;
      const mid = (cuts[j - 1] + cuts[j]) / 2;
      const cell = { at: cut(valueAt(a.at, b.at, mid), blockMs) * blockMs,
        row: cut(valueAt(a.lat, b.lat, mid) + 90 + step / 2, step),
        col: cut(wrapLon(valueAt(a.lon, continuousLon, mid)) + 180 + step / 2, step) % 900 };
      const index = cut(valueAt(a.metres, b.metres, mid), 1000), key = cellKey(cell);
      const block = blocks.get(key) ?? { ...cell, ms: 0, splits: new Map<number, number>() };
      block.ms += ms;
      block.splits.set(index, (block.splits.get(index) ?? 0) + ms);
      blocks.set(key, block);
      splitTime.set(index, (splitTime.get(index) ?? 0) + ms);
      tracedMs += ms;
    }
  }
  return { blocks, tracedMs, splitTime, broken, splitCount: activity.splits.length,
    // Include paused and uncovered time in the denominator; never inflate coverage over GPS gaps.
    sessionMs: Math.max(0, tracedMs, activity.elapsedMs, activity.endedAt - activity.startedAt) };
}

const ranges = [50, 100, 150, 200, 300];
const useful = (n: number | null | undefined) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const fraction = (ms: number, total: number) => total > 0 ? Math.min(1, ms / total) : 0;
export function summarizeRouteAir(plan: ReturnType<typeof routeAirPlan>, readings: readonly AirReading[]) {
  const sources = new Map(readings.map(reading => [cellKey(reading), reading]));
  const split = new Map<number, { ms: number; weighted: number }>();
  const categoryMs = Array<number>(6).fill(0);
  let aqMs = 0, pmMs = 0, aq = 0, pm = 0;
  for (const [key, block] of plan.blocks) {
    const row = sources.get(key);
    if (!row) continue;
    if (row.aq != null && useful(row.aq)) {
      aqMs += block.ms; aq += row.aq * block.ms;
      categoryMs[ranges.filter(cap => row.aq! > cap).length] += block.ms;
      for (const [index, ms] of block.splits) {
        const prior = split.get(index) ?? { ms: 0, weighted: 0 };
        split.set(index, { ms: prior.ms + ms, weighted: prior.weighted + ms * row.aq });
      }
    }
    if (row.pm25 != null && useful(row.pm25)) { pmMs += block.ms; pm += row.pm25 * block.ms; }
  }
  const coverage = fraction(aqMs, plan.sessionMs), pmCoverage = fraction(pmMs, plan.sessionMs);
  return { coverage, pmCoverage, traced: fraction(plan.tracedMs, plan.sessionMs),
    aq: coverage >= routeAirCoverage ? Math.round(aq / aqMs) : null,
    pm25: pmCoverage >= routeAirCoverage ? Math.round(pm / pmMs * 10) / 10 : null,
    categoryMs: coverage >= routeAirCoverage ? categoryMs : null,
    splits: Array.from({ length: plan.splitCount }, (_, index) => {
      const result = split.get(index), coverage = fraction(result?.ms ?? 0, plan.splitTime.get(index) ?? 0);
      return { coverage, aq: result && coverage >= routeAirCoverage && !plan.broken.has(index)
        ? Math.round(result.weighted / result.ms) : null };
    }) };
}
