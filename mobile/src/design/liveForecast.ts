import { useEffect, useState } from 'react';
import { ApiError, forecastDay, getLiveOutlook } from '../ApiService';
import type { LiveOutlookData, Point } from '../ApiService';
import { dayTime, localDay } from '../domain';
import type { Preferences } from '../domain';
import { commuteWindow } from '../../../mobile-rules/activity-planning.mjs';
import { token } from './PenNative';
import type { BindNode } from './PenNative';

const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'Asia/Jakarta' });
const dayOfMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone: 'Asia/Jakarta' });
const fullDate = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Jakarta' });
const stamp = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const bands = ['Good', 'Moderate', 'Caution', 'High caution'];
const bandColors = ['$av-chart-muted', '$av-moderate', '$av-caution', '$av-high'];
const details = { pyuCR: 'air', txTun: 'heat', ZEGgm: 'uv', QSXzl: 'rain' } as const;
const metrics = { 'Air quality': 'air', 'Heat index': 'heat', 'UV index': 'uv', Rain: 'rain' } as const;
const units = { air: '', heat: '°C', uv: '', rain: ' mm/h' };
type Metric = typeof details[keyof typeof details];
type Reading = Metric | 'rainChance' | 'pm25';
type Forecast = { data?: LiveOutlookData; error?: ApiError; loading: boolean };
type Period = LiveOutlookData['periods'][number];
export const forecastScreens = new Set(['I4T1y', 'jJqHn', 'A1zm7I', ...Object.keys(details)]);

export function useLiveForecast(token: string | undefined, area: string, day: string, coordinates?: Point) {
  const [attempt, setAttempt] = useState(0);
  const lat = coordinates?.lat, lon = coordinates?.lon;
  const location = lat === undefined || lon === undefined ? area : `${lat},${lon}`;
  const [result, setResult] = useState<(Forecast & { location: string; day: string; token: string })>();
  useEffect(() => {
    if (!token) { setResult(undefined); return; }
    const scope = { token, location, day };
    let current = true;
    const keep = (previous: typeof result) =>
      previous?.token === token && previous.location === location && previous.day === day ? previous.data : undefined;
    setResult(previous => ({ ...scope, data: keep(previous), loading: true }));
    void getLiveOutlook(token, lat === undefined || lon === undefined ? area : { lat, lon }, day).then(data => {
      if (current) setResult({ ...scope, data, loading: false });
    }).catch(error => {
      if (current) setResult(previous => ({ ...scope, data: keep(previous), loading: false,
        error: error instanceof ApiError ? error : new ApiError(502, 'Forecast unavailable.') }));
    });
    return () => { current = false; };
  }, [token, area, day, location, lat, lon, attempt]);
  const state = result?.token === token && result?.location === location && result?.day === day ? result : undefined;
  return { ...state, loading: state?.loading ?? Boolean(token), reload: () => setAttempt(value => value + 1),
    clear: () => { setResult(undefined); setAttempt(value => value + 1); } };
}

const clock = (period?: Period) => period ? time.format(Date.parse(period.start)) : '—';
const number = (value?: number | null) => value == null ? '—' : String(Math.round(value * 10) / 10);
const valueOf = (period: Period | undefined, reading: Reading) => period?.values[reading] ?? null;
const hour = 3600000;

function chartBar(period: Period, reading: Metric | 'rainChance', max: number, height: number) {
  const value = valueOf(period, reading);
  const color = reading === 'rainChance' || reading === 'rain' ? '$av-rain'
    : bandColors[period.levels[reading] ?? 0];
  return { style: {
    height: value === null ? 1 : Math.max(2, Math.min(height, height * value / max)),
    backgroundColor: value === null ? '#38383A' : token(color), opacity: 1,
  } };
}

function commuteSummary(forecast: Forecast, prefs: Preferences | null | undefined, returning: boolean, day: string, now: number) {
  const [from, until] = returning ? [prefs?.returnStart, prefs?.returnEnd] : [prefs?.departStart, prefs?.departEnd];
  const note = (message: string) => ({ time: '—', note: message });
  if (!from || !until) return note('Set a time range to compare your commute.');
  if (forecast.loading) return note('Checking your commute window…');
  const data = forecast.data;
  if (forecast.error || !data) return note('A current forecast is needed to compare times.');
  let date = localDay(Date.parse(day));
  if (day === forecastDay(0, now) && dayTime(date, until) <= now) date = localDay(now + 24 * hour);
  const start = dayTime(date, from);
  const end = dayTime(date, until);
  if (!(start < end)) return note('Check your saved time range.');
  const result = commuteWindow({
    rain_mode: data.rainMode, resolution_minutes: 60, warnings: data.warnings,
    periods: data.periods.map(period => ({
      start: period.start, end: new Date(Date.parse(period.start) + hour).toISOString(),
      levels: {
        air: period.levels.air ?? undefined, heat: period.levels.heat ?? undefined,
        uv: period.levels.uv ?? undefined, rain: period.levels.rain ?? undefined,
      },
      indicators: [],
    })),
  }, { start: new Date(start).toISOString(), end: new Date(end).toISOString() },
  { now: new Date(now).toISOString(), sensitivities: prefs?.sensitivity ?? [] });
  if (!result.recommended) {
    return note(result.status === 'similar' ? 'Conditions are similar throughout your window.'
      : 'Not enough complete forecast hours. Try a wider window.');
  }
  const { start: recommended, end: recommendedEnd } = result.recommended;
  const timestamp = Date.parse(recommended);
  const warning = data.warnings.some(item => Date.parse(item.effective) < Date.parse(recommendedEnd) &&
    timestamp < Date.parse(item.expires));
  return {
    time: `${localDay(timestamp) !== localDay(now) ? stamp.format(timestamp) : time.format(timestamp)} WIB`,
    note: warning ? 'A BMKG warning overlaps this time. Check the official warning below.'
      : result.status === 'rain_throughout' ? 'Rain expected throughout the window. Consider rain protection.'
      : 'Better conditions compared with other hours in your window.',
  };
}

export function forecastBinding(screen: string, forecast: Forecast, selected: number, select: (index: number) => void,
  prefs?: Preferences | null, now = Date.now()): BindNode {
  const periods = forecast.data?.periods ?? [];
  const first = periods[0];
  const last = periods.at(-1);
  const mid = periods[Math.floor(periods.length / 2)];
  const rainPeriods = periods.slice(0, 12);
  const rainCardPeriods = rainPeriods.slice(0, 10);
  const metric = Object.hasOwn(details, screen) ? details[screen as keyof typeof details] : undefined;
  const shownStatus = forecast.error?.status === 401 ? 'Log in again' : forecast.loading ? 'Loading…'
    : forecast.error ? (forecast.data ? 'Previous forecast' : 'Unavailable · retry') : undefined;
  const max = { air: 150, heat: 45, uv: 12, rain: 10 };
  for (const period of periods) {
    for (const key of Object.keys(max) as Metric[]) max[key] = Math.max(max[key], valueOf(period, key) ?? 0);
  }
  const day = forecastDay(selected, now);
  const commute = screen === 'A1zm7I' ? [commuteSummary(forecast, prefs, false, day, now), commuteSummary(forecast, prefs, true, day, now)] : [];
  const actualWarning = forecast.data?.warnings.find(item =>
    (selected === 0 && Date.parse(item.effective) <= now && now < Date.parse(item.expires))
    || (first && last && Date.parse(item.effective) < Date.parse(last.start) + hour && Date.parse(first.start) < Date.parse(item.expires)));
  const peak = (reading: Metric | 'rainChance', values = periods) => values.reduce<Period | undefined>((best, period) =>
    valueOf(period, reading) !== null && (best === undefined || valueOf(period, reading)! > valueOf(best, reading)!) ? period : best, undefined);
  const periodStamp = (period: Period) => stamp.format(Date.parse(period.start));
  const axisTime = (period?: Period) => first && last && localDay(Date.parse(first.start)) !== localDay(Date.parse(last.start)) && period
    ? periodStamp(period) : clock(period);
  const compactAxisTime = (period?: Period) => period && first && localDay(Date.parse(period.start)) !== localDay(Date.parse(first.start))
    ? `${clock(period)} +1d` : clock(period);
  const label = (reading: Metric) => {
    if (shownStatus) return shownStatus;
    const level = first?.levels[reading];
    if (valueOf(first, reading) === null) return 'Not available';
    return level == null ? 'Hourly forecast' : reading === 'rain'
      ? ['Below 1 mm/h', 'Light rain', 'Moderate rain', 'Heavy rain'][level] : bands[level];
  };
  const summary = forecast.error
    ? forecast.data ? `Previous forecast · ${stamp.format(Date.parse(forecast.data.generatedAt))} WIB` : forecast.error.message
    : forecast.loading ? 'Loading forecast…' : first ? 'Hourly area forecast · Open-Meteo' : 'No forecast available.';
  const position = (nodes: readonly { id: string }[] | undefined, id: string) => nodes?.findIndex(node => node.id === id) ?? -1;
  const slotBar = (period: Period | undefined, reading: Metric | 'rainChance', scale: number, height: number) =>
    period ? chartBar(period, reading, scale, height) : { hidden: true };
  const payload = (period: Period | undefined, reading: Metric) => `${number(valueOf(period, reading))}${valueOf(period, reading) === null ? '' : units[reading]}`;

  return (node, parents) => {
    const name = node.name ?? '';
    const parent = parents.at(-1);
    const dateName = [node, ...parents.slice().reverse()].map(item => item.name ?? '').find(n => /^Select \w+ \d+ September 2026$/.test(n));
    if (dateName) {
      const index = Number(dateName.match(/\d+/)?.[0]) - 24;
      const date = Date.parse(forecastDay(index, now));
      const current = selected === index;
      if (node.name === dateName) return { selected: current, label: fullDate.format(date), onPress: () => select(index) };
      if (name.endsWith('weekday')) return { content: weekday.format(date) };
      if (/^Day \d+/.test(name)) return { content: dayOfMonth.format(date), style: { color: current ? '#000000' : '#FFFFFF' } };
      if (/^Date \d+( · selected)?$/.test(name)) return { style: { backgroundColor: current ? '#F5F5F7' : 'transparent' } };
    }
    for (const [design, reading] of Object.entries(metrics)) {
      if (name === `Current ${design}`) return { content: number(valueOf(first, reading)) };
      if (name === `${design} status`) return { content: label(reading) };
      if (parent?.name === `${design} · 30-minute forecast bars` && node.type === 'rectangle') {
        return slotBar(periods[position(parent.children, node.id)], reading, max[reading], 40);
      }
      if (parent?.name === `${design} · time range`) return { content: compactAxisTime(node === parent.children?.[0] ? first : last) };
    }
    if (metric) {
      if (['AQI Value', 'Heat index Value', 'UV index Value', 'Rain Value'].includes(name)) {
        return { content: metric === 'heat' ? payload(first, metric) : number(valueOf(first, metric)) };
      }
      if (['AQI Sub', 'Heat index Sub', 'UV index Sub', 'Rain Sub'].includes(name)) {
        return { content: `${metric === 'rain' ? 'Rain intensity · mm/h' : metric === 'air' ? 'US AQI' : metric === 'heat' ? 'Heat index' : 'UV index'} · ${clock(first)}` };
      }
      if (name === 'Level Text') return { content: label(metric).toUpperCase() };
      if (parent?.name?.includes('dense half-hour forecast') && node.type === 'rectangle') {
        return slotBar(periods[position(parent.children, node.id)], metric, max[metric], 64);
      }
      if (parent?.name?.includes('forecast time axis')) {
        return { content: clock([first, mid, last][position(parent.children, node.id)]) };
      }
      if (name.endsWith(' Meaning')) return { content: shownStatus ? summary : first && last
        ? `Hourly forecast · ${axisTime(first)}–${axisTime(last)} WIB` : summary };
      if (/^Peak .+ value$/.test(name)) {
        const highest = peak(metric);
        return { content: highest ? `${payload(highest, metric)} at ${clock(highest)}` : '—' };
      }
      if (/^At \d/.test(name)) {
        const row = /row 2$/.test(parent?.name ?? '') ? mid : last;
        return { content: name.endsWith('label') ? `At ${clock(row)}` : payload(row, metric) };
      }
      if (name === 'Concentration') return { content: parents.some(item => item.name?.startsWith('PM2.5')) ? number(valueOf(first, 'pm25')) : '—' };
      if (name === 'Pollutant name' && node.content === 'PM2.5 (main)') return { content: 'PM2.5' };
      if (name === 'Note Text') return { content: 'Modelled pollution estimate, not a local measurement. A dash means no data.' };
      if (/outlook (source )?note$/.test(name)) return { content: 'Hourly area forecast from Open-Meteo, not an on-site measurement.' };
    }
    if (/^Rain Col \d+$/.test(name) && !rainCardPeriods[Number(name.slice(9))]) return { hidden: true };
    if (name === 'Rain Bar' && parent?.name?.startsWith('Rain Col ')) {
      return slotBar(rainCardPeriods[Number(parent.name.slice(9))], 'rainChance', 100, 38);
    }
    if (name === 'Range Start' || name === 'Range End') {
      return { content: compactAxisTime(name === 'Range Start' ? first : rainCardPeriods.at(-1)) };
    }
    if (name === 'Rain Fact' || name === 'Rain Statement') {
      const highest = peak('rainChance', name === 'Rain Fact' ? rainCardPeriods : rainPeriods);
      return { content: shownStatus ? summary : highest
        ? `Peak rain chance: ${number(highest.values.rainChance)}% at ${periodStamp(highest)} WIB` : 'Rain chance unavailable',
        style: { width: '100%' } };
    }
    if (name === 'Rain Advice') return { content: !shownStatus && actualWarning
      ? `BMKG: ${actualWarning.headline}` : 'Hourly rain chance · Open-Meteo' };
    if (screen === 'A1zm7I') {
      const column = [node, ...parents].find(item => /^Rain chance · \d/.test(item.name ?? ''));
      const index = column ? Number(column.name?.match(/\d+/)?.[0]) - 6 : -1;
      if (column === node && !rainPeriods[index]) return { hidden: true };
      if (index >= 0 && name === 'Bar') return slotBar(rainPeriods[index], 'rainChance', 100, 56);
      if (index >= 0 && /^Tick /.test(name)) return { content: clock(rainPeriods[index]).split(':')[0] };
      if (name === 'Hourly rain text summary') return { content: first && rainPeriods.length
        ? `${periodStamp(first)}–${periodStamp(rainPeriods.at(-1)!)} WIB · hourly rain chance`
        : 'Hourly rain chance · Open-Meteo', style: { width: '100%' } };
      if (name === 'Mode Text') return { content: rainPeriods.some(period => period.values.rainChance !== null)
        ? 'HOURLY FORECAST' : 'RAIN DATA UNAVAILABLE' };
      if (name === 'Level RAIN LIKELY') return { hidden: true };
      if (name === 'Window Leave home' || name === 'Window Head back') return {
        style: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
      };
      if (name === 'W Text') return { style: { flexGrow: 0, flexBasis: 'auto', width: '100%' } };
      if (name === 'W Badge') return { hidden: true };
      if (name === 'W Time' || name === 'W Note') {
        const result = commute[parents.some(item => item.name === 'Window Head back') ? 1 : 0];
        return name === 'W Time' ? { content: result.time }
          : { content: result.note, style: { flexGrow: 0, flexBasis: 'auto', width: '100%' } };
      }
      if (name === 'Warn Title') return { content: !shownStatus
        ? actualWarning?.headline ?? (forecast.data?.warningAvailable ? 'No BMKG warnings for this period' : 'BMKG warnings unavailable')
        : 'BMKG warnings unavailable', style: { flexShrink: 1 } };
      if (name === 'Warn Body') return { content: actualWarning && !shownStatus
        ? `BMKG · valid until ${stamp.format(Date.parse(actualWarning.expires))} WIB` : 'Official warnings · BMKG' };
    }
  };
}
