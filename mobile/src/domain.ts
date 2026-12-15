import type { Activity, Hour, Point } from './ApiService';

export const cities = ['Bandung', 'Jakarta', 'Yogyakarta', 'Surabaya'] as const;
export type City = typeof cities[number];
export const sensitivities = { air: 'Polusi atau debu', heat: 'Cuaca panas', uv: 'Sinar matahari' };
export type Sensitivity = keyof typeof sensitivities;
export const comfortRatings = ['Nyaman', 'Cukup', 'Kurang nyaman'] as const;
export const comfortTags = ['Terasa panas', 'Gerah atau lembap', 'Terik atau silau', 'Udara berdebu', 'Hujan mengganggu'];
export const notices = ['Ringkasan harian', 'Perkiraan hujan', 'Pengingat waktu terbaik'];
export const gearLabels: Record<string, string> = {
  rain_protection: 'Payung atau jas hujan', sunscreen: 'Tabir surya', hat: 'Topi atau kacamata hitam',
  water: 'Air minum', mask: 'Pertimbangkan membawa masker', light_clothing: 'Pakaian ringan atau cepat kering',
};
export const factors = { air: 'Kualitas udara', heat: 'Panas', uv: 'UV', rain: 'Hujan' };
export type Factor = keyof typeof factors;
type CheckIn = { rating: typeof comfortRatings[number]; tags: string[]; levels: Partial<Record<Factor, number>> };
export type Session = { id: string; activity: Activity; city: City; area?: string; planId?: string; start: number; end: number; exposure: [number, number, number] | null; checkIn?: CheckIn };
export type Preferences = {
  city: City; activity: Activity; sensitivity: Sensitivity[]; activeStart: string; activeEnd: string;
  departStart: string; departEnd: string; returnStart: string; returnEnd: string; activities?: string[];
  area?: string; coordinates?: Point; searchedPlace?: boolean;
  forecastPriorities?: Factor[]; activityReminders?: boolean;
};
export const defaults: Preferences = {
  city: 'Bandung', activity: 'Jalan kaki', sensitivity: [], activeStart: '', activeEnd: '',
  departStart: '', departEnd: '', returnStart: '', returnEnd: '',
};
export type PlannedActivity = { id: string; activity: Activity; start: number; end: number; city: City; area?: string; coordinates?: Point;
  routineId?: string; title?: string; sport?: string; routeId?: string };
export type WeeklyRoutine = { id: string; activity: Activity; area: string; coordinates?: Point; city: City; days: number[]; time: string; duration: number; createdAt: number };
export type CalendarEvent = { id: number; title: string; start: number; end: number };
export type ProfileData = {
  plans?: PlannedActivity[];
  routines?: WeeklyRoutine[];
  calendarEvents?: CalendarEvent[];
  skippedOccurrences?: string[];
  haptics?: boolean;
  askForCheckIns?: boolean;
  name: string; preferences: Preferences | null; sessions: Session[];
  exposure: boolean; adapt: boolean; hidePattern: boolean;
  notifications: string[]; briefAt: string; quietStart: string; quietEnd: string;
  widgetCity: boolean; widgetActivity: Activity | null; hiddenGear: string[];
  checkedGear: { day: string; ids: string[] }; timer: { activity: Activity; city: City; start: number } | null;
};
export const newProfile = (name: string): ProfileData => ({
  name, preferences: null, sessions: [], exposure: false, adapt: false, hidePattern: false,
  notifications: [], briefAt: '07:00', quietStart: '22:00', quietEnd: '06:00',
  widgetCity: true, widgetActivity: null, hiddenGear: [], checkedGear: { day: '', ids: [] }, timer: null,
});

export function localDay(at = Date.now()) {
  return new Date(at + 7 * 3600000).toISOString().slice(0, 10);
}
export function localClock(at: number) {
  return new Date(at + 7 * 3600000).toISOString().slice(11, 16);
}
export function minutes(value: string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}
export function dayTime(day: string, clock: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || minutes(clock) === null) return NaN;
  const at = Date.parse(`${day}T${clock}:00+07:00`);
  return Number.isFinite(at) && localDay(at) === day ? at : NaN;
}
export function toggle<T>(items: T[], value: T) {
  return items.includes(value) ? items.filter(item => item !== value) : [...items, value];
}
export function levels(hour: Hour): Record<Factor, number> {
  const category = (value: number, cuts: number[]) => cuts.filter(cut => value >= cut).length;
  return {
    air: category(hour.aqi, [51, 101, 151]), heat: category(hour.temperature, [28, 32, 36]),
    uv: category(hour.uv, [3, 6, 8]), rain: category(hour.rain, [30, 60, 85]),
  };
}

export function summarizeSession(start: number, end: number, hours: readonly Hour[]) {
  const exposure: [number, number, number] = [0, 0, 0];
  const snapshot: Record<Factor, number> = { air: 0, heat: 0, uv: 0, rain: 0 };
  let covered = 0;
  for (const hour of hours) {
    const duration = Math.max(0, Math.min(end, hour.at + 3600000) - Math.max(start, hour.at));
    if (!duration) continue;
    covered += duration;
    const level = levels(hour);
    exposure[0] += hour.uv * duration / 3600000;
    exposure[1] += level.heat * duration / 3600000;
    exposure[2] += level.air * duration / 3600000;
    for (const key of Object.keys(snapshot) as Factor[]) snapshot[key] = Math.max(snapshot[key], level[key]);
  }
  return covered === end - start && covered > 0 ? { exposure, snapshot } : null;
}

export function pattern(sessions: readonly Session[]) {
  const rows = sessions.flatMap(session => session.checkIn ? [session.checkIn] : []);
  if (rows.length < 14) return [];
  return (Object.keys(factors) as Factor[]).flatMap(factor => {
    const high = rows.filter(row => (row.levels[factor] ?? -1) >= 2);
    const low = rows.filter(row => (row.levels[factor] ?? 2) < 2);
    if (high.length < 4 || low.length < 4) return [];
    const uncomfortable = (group: CheckIn[]) => group.filter(row => row.rating === 'Kurang nyaman').length;
    const highCount = uncomfortable(high);
    const lowCount = uncomfortable(low);
    const difference = highCount / high.length - lowCount / low.length;
    return difference >= 0.25 ? [{ factor, highCount, lowCount, highTotal: high.length, lowTotal: low.length, difference }] : [];
  }).sort((a, b) => b.difference - a.difference).slice(0, 2);
}

export function sessionError(start: number, end: number, sessions: Session[], id?: string, now = Date.now()) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 'Isi tanggal dan waktu selesai setelah waktu mulai.';
  if (end > now) return 'Waktu selesai tidak boleh di masa depan.';
  if (end < now - 90 * 86400000) return 'Catat sesi dalam 90 hari terakhir.';
  if (localDay(start) !== localDay(end - 1)) return 'Catat sesi yang melewati tengah malam sebagai dua sesi.';
  if (sessions.some(session => session.id !== id && start < session.end && end > session.start)) return 'Waktu bertumpang tindih dengan sesi lain.';
  return null;
}
