import { activityScore, bestTime, commuteWindow, gearUp } from '../../mobile-rules/activity-planning.mjs';
import type { ActivityKey, Period } from '../../mobile-rules/activity-planning.mjs';
import type { Activity, Hour, Outlook } from './ApiService';
import { dayTime, levels, localDay, pattern } from './domain';
import type { Preferences, ProfileData, Sensitivity } from './domain';

const keys: Record<Activity, ActivityKey> = {
  'Jalan kaki': 'walking', Lari: 'running', Bersepeda: 'cycling',
  'Perjalanan harian': 'commuting', 'Aktivitas luar ruang': 'general',
};
export const levelLabels = ['Baik', 'Sedang', 'Waspada', 'Waspada tinggi'];
const iso = (at: number) => new Date(at).toISOString();
export const asPeriod = (hour: Hour): Period => ({
  start: iso(hour.at), end: iso(hour.at + 3600000), levels: levels(hour),
  indicators: [{ type: 'relative_humidity', value: hour.humidity }],
});
function analysisData(outlook: Outlook) {
  return { resolution_minutes: 60, rain_mode: 'B', periods: outlook.hours.map(asPeriod), warnings: [] };
}
const preferences = (profile: ProfileData) => profile.preferences!;
export function emphasis(profile: ProfileData): Sensitivity[] {
  const personal = preferences(profile).sensitivity;
  if (!profile.adapt || profile.hidePattern) return personal;
  const fromJournal = pattern(profile.sessions).map(row => row.factor).filter((key): key is Sensitivity => key !== 'rain');
  return [...new Set([...personal, ...fromJournal])];
}
export function scoreFor(hour: Hour, profile: ProfileData, activity = preferences(profile).activity) {
  return activityScore(levels(hour), keys[activity], emphasis(profile));
}
export function recommendedGear(hour: Hour, profile: ProfileData) {
  return gearUp(asPeriod(hour), { sensitivities: emphasis(profile) });
}
export function recommendations(outlook: Outlook, profile: ProfileData) {
  const prefs = preferences(profile);
  const anchor = outlook.updatedAt;
  const day = localDay(anchor);
  const nextDay = localDay(anchor + 86400000);
  const tomorrow = dayTime(nextDay, '00:00');
  const date = prefs.activeEnd && dayTime(day, prefs.activeEnd) <= anchor ? nextDay : day;
  const from = prefs.activeStart ? dayTime(date, prefs.activeStart) : anchor;
  const until = prefs.activeEnd ? dayTime(date, prefs.activeEnd) : (tomorrow - anchor < 7200000 ? tomorrow + 86400000 : tomorrow);
  return bestTime(analysisData(outlook), { start: iso(from), end: iso(until) }, {
    activity: keys[prefs.activity], now: iso(anchor), sensitivities: emphasis(profile),
  });
}
export function commute(outlook: Outlook, prefs: Preferences, start: string, end: string) {
  if (!start || !end) return null;
  const anchor = outlook.updatedAt;
  const today = localDay(anchor);
  const day = dayTime(today, end) <= anchor ? localDay(anchor + 86400000) : today;
  return commuteWindow(analysisData(outlook), { start: iso(dayTime(day, start)), end: iso(dayTime(day, end)) },
    { now: iso(anchor), sensitivities: prefs.sensitivity });
}
