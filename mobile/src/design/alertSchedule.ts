import { dayTime, localClock, localDay, minutes } from '../domain.ts';
import type { LiveOutlookData } from '../ApiService';
import type { PlannedActivity, ProfileData } from '../domain';

export const alertNames = ['Daily brief', 'Rain heads-up', 'Best time reminder'] as const;
const hour = 3600000;

export function alertSchedule(profile: ProfileData, forecast: LiveOutlookData | undefined, plans: PlannedActivity[], now: number) {
  const result: { id: string; at: number; title: string; body: string }[] = [];
  const add = (kind: typeof alertNames[number], at: number, body: string) => {
    if (!(at > now) || !profile.notifications.includes(kind)) return;
    const time = minutes(localClock(at))!;
    const start = minutes(profile.quietStart), end = minutes(profile.quietEnd);
    if (start !== null && end !== null && start !== end &&
        (start < end ? time >= start && time < end : time >= start || time < end)) return;
    const id = `aeriva:${kind}:${localDay(at)}`;
    if (!result.some(item => item.id === id)) result.push({ id, at, title: kind, body });
  };
  for (let offset = 0; offset < 7; offset++) {
    const day = localDay(now + offset * 86400000);
    const brief = dayTime(day, profile.briefAt);
    const next = forecast?.periods.find(period => {
      const at = Date.parse(period.start);
      return at <= brief && brief < at + hour;
    });
    const readings = [next?.values.air != null && `AQI ${Math.round(next.values.air)}`,
      next?.values.rainChance != null && `rain ${Math.round(next.values.rainChance)}%`].filter(Boolean);
    add('Daily brief', brief, readings.length ? `Saved outlook: ${readings.join(' · ')}. Open AERIVA for updates.`
      : 'Open AERIVA for the latest outlook.');
    const prefs = profile.preferences;
    const windows = [[prefs?.departStart, prefs?.departEnd], [prefs?.returnStart, prefs?.returnEnd]];
    for (const [from, to] of windows) {
      if (!from || !to) continue;
      const start = dayTime(day, from), end = dayTime(day, to);
      const rainy = forecast?.periods.some(period => {
        const time = Date.parse(period.start);
        return time < end && time + hour > start && (
          (period.values.rainChance ?? 0) >= 60 || (period.levels.rain ?? 0) >= 1);
      });
      if (rainy) add('Rain heads-up', start - 15 * 60000, 'The saved forecast suggests rain during your commute. Open AERIVA for updates.');
    }
  }
  for (const plan of plans) add('Best time reminder', plan.start - 15 * 60000, 'Your saved activity starts soon. Check the latest conditions before leaving.');
  return result;
}
