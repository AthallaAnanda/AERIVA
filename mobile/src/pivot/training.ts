import type { Intervals, SavedActivity, SensorSample, Sport } from './recordingModel.ts';

export type WeeklyGoal = { sport: Sport; metric: 'distance' | 'minutes' | 'activities'; target: number };
const day = 86_400_000;
const wib = 7 * 3_600_000;
export function weekWindow(at: number) {
  const midnight = Math.floor((at + wib) / day) * day - wib;
  const weekday = new Date(midnight + wib).getUTCDay();
  const start = midnight - ((weekday + 6) % 7) * day;
  return { start, end: start + 7 * day };
}

export function weeklyProgress(history: readonly SavedActivity[], goal: WeeklyGoal, now = Date.now()) {
  const { start, end } = weekWindow(now);
  const distinct = new Map(history.filter(row => row.sport === goal.sport && row.startedAt >= start && row.startedAt < end &&
    row.source !== 'legacy').map(row => [row.id, row]));
  return [...distinct.values()].reduce((total, row) => total + (goal.metric === 'activities' ? 1
    : goal.metric === 'minutes' ? row.activeMs / 60_000
    : row.source === 'gps' || row.source === 'imported' ? row.metres / 1000 : 0), 0);
}

export function personalBests(history: readonly SavedActivity[], sport: Sport) {
  let longest: SavedActivity | undefined, fastest: { activity: SavedActivity; movingMs: number } | undefined;
  for (const row of history) {
    if (row.sport !== sport || row.source !== 'gps') continue;
    if (row.metres > (longest?.metres ?? 0)) longest = row;
    if (row.gaps) continue;
    row.splits.forEach((split, index) => {
      if (split.metres !== (index + 1) * 1000) return;
      const movingMs = split.movingMs - (row.splits[index - 1]?.movingMs ?? 0);
      if (movingMs >= 20_000 && (!fastest || movingMs < fastest.movingMs)) fastest = { activity: row, movingMs };
    });
  }
  return { longest, fastest };
}

const whole = (s: string) => /^\d{1,4}$/.test(s.trim()) ? Number(s) : NaN;
export function intervalSettings(work: string, rest: string, rounds: string): Intervals | null {
  const w = whole(work), r = whole(rest), n = whole(rounds);
  return w >= 10 && w <= 1800 && r >= 5 && r <= 1800 && n >= 1 && n <= 30
    ? { workMs: w * 1000, restMs: r * 1000, repeats: n } : null;
}

export function intervalProgress(intervals: Intervals, activeMs: number) {
  const roundLength = intervals.workMs + intervals.restMs;
  const elapsed = Math.max(0, activeMs);
  if (elapsed >= roundLength * (intervals.repeats - 1) + intervals.workMs) return null;
  const round = Math.floor(elapsed / roundLength), within = elapsed % roundLength;
  const work = within < intervals.workMs;
  return { round: round + 1, work, remainingMs: (work ? intervals.workMs : roundLength) - within };
}

export function sensorOverview(samples: readonly SensorSample[]) {
  const metrics = ['bpm', 'cadence', 'watts'] as const;
  return metrics.flatMap(key => {
    const values = samples.flatMap(sample => sample[key] == null ? [] : [sample[key]]);
    return values.length ? [{ key, count: values.length, mean: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
      peak: values.reduce((peak, value) => Math.max(peak, value), 0) }] : [];
  });
}
