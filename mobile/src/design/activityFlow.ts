import { activityScore } from '../../../mobile-rules/activity-planning.mjs';
import type { ActivityKey } from '../../../mobile-rules/activity-planning.mjs';
import type { Activity, LiveOutlookData } from '../ApiService';
import { dayTime, localClock, localDay } from '../domain';
import type { PlannedActivity, ProfileData, Sensitivity } from '../domain';

export const dayMs = 86400000;
const hourMs = 3600000;
export const activityNames: Record<Activity, string> = {
  'Jalan kaki': 'Walking', Lari: 'Running', Bersepeda: 'Cycling', 'Perjalanan harian': 'Commute', 'Aktivitas luar ruang': 'Outdoor activity',
};
const keys: Record<Activity, ActivityKey> = {
  'Jalan kaki': 'walking', Lari: 'running', Bersepeda: 'cycling', 'Perjalanan harian': 'commuting', 'Aktivitas luar ruang': 'general',
};
export const clockRange = (start: number, end: number) => `${localClock(start)}–${localClock(end)}${localDay(start) === localDay(end) ? '' : ' (+1 day)'}`;
export const dateLabel = (day: string) => new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta',
}).format(Date.parse(`${day}T00:00:00+07:00`));

export function plansForDay(profile: ProfileData | undefined, day: string) {
  const weekday = new Date(`${day}T12:00:00+07:00`).getUTCDay();
  const planned: PlannedActivity[] = (profile?.routines ?? []).flatMap(routine => {
    const start = dayTime(day, routine.time);
    return routine.days.includes(weekday) && start >= routine.createdAt ? [{
      id: `${routine.id}:${day}`, routineId: routine.id, activity: routine.activity, city: routine.city,
      area: routine.area, coordinates: routine.coordinates, start, end: start + routine.duration * 60000,
    }] : [];
  });
  return [...(profile?.plans ?? []).filter(plan => localDay(plan.start) === day), ...planned]
    .filter(plan => !profile?.skippedOccurrences?.includes(plan.id) && !profile?.sessions.some(session => session.planId === plan.id))
    .sort((a, b) => a.start - b.start);
}

export function planScore(data: LiveOutlookData | undefined, start: number, end: number, activity: Activity, sensitivity: Sensitivity[]) {
  if (!data || !(start < end)) return null;
  const scores = [];
  for (let hour = Math.floor(start / hourMs) * hourMs; hour < end; hour += hourMs) {
    const period = data.periods.find(item => Date.parse(item.start) === hour);
    if (!period) return null;
    const { air, heat, uv, rain } = period.levels;
    const warned = data.warnings.some(warning => Date.parse(warning.effective) < Math.min(end, hour + hourMs)
      && Math.max(start, hour) < Date.parse(warning.expires));
    const score = activityScore({ air: air ?? undefined, heat: heat ?? undefined, uv: uv ?? undefined,
      rain: warned ? 3 : rain ?? undefined }, keys[activity], sensitivity);
    if (score.status !== 'available') return null;
    scores.push(score);
  }
  return scores.reduce((lowest, score) => score.score < lowest.score ? score : lowest);
}

export function suggestedTimes(data: LiveOutlookData | undefined, day: string, duration: number, activity: Activity,
  sensitivity: Sensitivity[], now = Date.now(), spread = false) {
  const candidates = (data?.periods ?? []).flatMap(period => {
    const start = Date.parse(period.start);
    if (start < now || localDay(start) !== day) return [];
    const end = start + duration * 60000;
    const score = planScore(data, start, end, activity, sensitivity);
    return score ? [{ start, end, score }] : [];
  });
  const ranked = candidates.sort((a, b) => b.score.score - a.score.score || a.start - b.start);
  if (!spread) return ranked.slice(0, 3);
  const spaced: typeof ranked = [];
  for (const option of ranked) {
    if (spaced.every(pick => Math.abs(pick.start - option.start) >= 2 * hourMs)) spaced.push(option);
    if (spaced.length === 3) return spaced;
  }
  return [...spaced, ...ranked.filter(option => !spaced.includes(option))].slice(0, 3);
}
