import type { PlanningData, PlanningPeriod, Recommendation } from '../coreApi';
import { localClock, localDay } from '../domain';
import { token } from './PenNative';
import type { NodeBinding, PenNode } from './PenNative';

type Options = { id: string; data: PlanningData | null; recommendation: Recommendation | null; recommendationLoading: boolean; recommendationError: string; day: number; area: string; loading: boolean; error: string; retry: () => void; select: (day: number) => void };
const screens = ['I4T1y', 'pyuCR', 'txTun', 'ZEGgm', 'QSXzl', 'A1zm7I'];
const keys: Record<string, string> = { 'Air quality': 'us_aqi', 'Heat index': 'apparent_temperature', 'UV index': 'uv_index', 'Rain': 'rain_amount' };
const levels: Record<string, string> = { us_aqi: 'air', apparent_temperature: 'heat', uv_index: 'uv', rain_amount: 'rain' };
const titles: Record<string, string> = { pyuCR: 'Air quality', txTun: 'Heat index', ZEGgm: 'UV index', QSXzl: 'Rain' };
const colors = ['$av-good', '$av-moderate', '$av-caution', '$av-high'];
const names = ['Good', 'Moderate', 'Caution', 'High caution'];
const clock = (period?: PlanningPeriod) => period ? localClock(Date.parse(period.start)) : '—';
const valueOf = (p: PlanningPeriod | undefined, key: string) => p?.indicators.find(item => item.type === key)?.value ?? null;
const display = (value: number | null) => value === null ? '—' : String(Math.round(value * 10) / 10);
const dateAt = (day: number) => { const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() + day); return date.getTime(); };

export function forecastBinding(node: PenNode, ancestors: PenNode[], options: Options): NodeBinding | undefined {
  const { id, data, day, area, loading, error, retry, select } = options;
  const n = node.name ?? '', parent = ancestors.at(-1), trail = ancestors.map(item => item.name ?? '').join('/');
  const date = localDay(dateAt(day));
  const periods = (data?.periods ?? []).filter(p => localDay(Date.parse(p.start)) === date);
  const current = periods[0];
  const detailTitle = titles[id];
  const metric = detailTitle ?? Object.keys(keys).find(name => trail.includes(`${name} summary`));
  const key = metric ? keys[metric] : undefined;
  const reading = key ? valueOf(current, key) : null;
  const grade = key ? current?.levels[levels[key]] : null;
  const status = loading ? 'Loading' : error ? 'Unavailable' : reading === null ? 'Unavailable' : grade == null ? 'Status unavailable' : key === 'rain_amount' && reading === 0 ? 'No rain' : key === 'rain_amount' ? ['Light rain', 'Moderate rain', 'Heavy rain', 'Very heavy rain'][grade] : names[grade];
  const dated = [...ancestors, node].find(item => /^Select .* September 2026$/.test(item.name ?? ''));
  const dateIndex = dated ? Number(dated.name?.match(/\d+/)?.[0]) - 24 : -1;
  if (dated && dateIndex >= 0 && dateIndex <= 6 && id !== 'A1zm7I') {
    const when = new Date(dateAt(dateIndex));
    if (node === dated) return { onPress: () => select(dateIndex), selected: day === dateIndex, label: when.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) };
    if (node.type === 'text' && /weekday$/.test(n)) return { content: when.toLocaleDateString('en-GB', { weekday: 'short' }) };
    if (node.type === 'text' && /^Day \d+/.test(n)) return { content: when.toLocaleDateString('en-GB', { day: 'numeric' }), style: { color: day === dateIndex ? '#000000' : '#FFFFFF' } };
    if (/^Date \d+( · selected)?$/.test(n)) return { style: { backgroundColor: day === dateIndex ? '#F5F5F7' : 'transparent' } };
  }
  if (!screens.includes(id)) return;
  if (id === 'I4T1y' && n === 'Metric label' && metric === 'Heat index') return { content: 'Feels like' };
  if (id === 'txTun' && n === 'Nav Title') return { content: 'Feels like' };
  if (key && node.type === 'text' && (n === `Current ${metric}` || n === `${metric} Value` || (metric === 'Air quality' && n === 'AQI Value'))) {
    return { content: display(reading) + (id === 'txTun' && reading !== null ? '°C' : ''), style: { color: token(reading === null || grade == null ? '$av-text-supporting' : key === 'rain_amount' ? '$av-rain' : colors[grade]) } };
  }
  if (key && id !== 'I4T1y' && /^Level (MODERATE|CAUTION|HIGH CAUTION|LIGHT RAIN)$/.test(n)) {
    return { style: { backgroundColor: token(reading === null || grade == null ? '$av-text-supporting' : key === 'rain_amount' ? '$av-rain' : colors[grade]) } };
  }
  if (key && node.type === 'text' && (n === `${metric} status` || n === 'Level Text') && id !== 'A1zm7I') {
    return { content: id === 'I4T1y' ? status : status.toUpperCase(), style: { color: id !== 'I4T1y' ? '#000000' : token(reading === null || grade == null ? '$av-text-supporting' : key === 'rain_amount' ? '$av-rain' : colors[grade]) } };
  }
  if (key && node.type === 'text' && (n === `${metric} Sub` || n === 'AQI Sub')) return { content: `${key === 'us_aqi' ? 'US AQI' : key === 'apparent_temperature' ? 'Feels like' : key === 'uv_index' ? 'UV index' : 'Rain · mm/h'} at ${clock(current)}` };
  if (node.type === 'text' && key && (/ axis \d/.test(n) || / · \d\d:\d\d$/.test(n))) {
    const original = n.match(/(?:axis | · )(\d\d):(\d\d)/);
    const target = original && Number(original[1]) === 9 ? 0 : original && Number(original[1]) === 15 ? 6 : 12;
    return { content: clock(periods[Math.min(target, Math.max(0, periods.length - 1))]) };
  }
  if (key && node.type === 'rectangle' && parent && /forecast bars|dense half-hour forecast/.test(parent.name ?? '')) {
    const index = parent.children?.findIndex(item => item.id === node.id) ?? 0;
    const period = periods[Math.floor(index / 2)];
    const val = valueOf(period, key);
    const max = key === 'us_aqi' ? 200 : key === 'apparent_temperature' ? 45 : key === 'uv_index' ? 12 : 10;
    const graphHeight = typeof parent.height === 'number' ? parent.height : 40;
    const level = period?.levels[levels[key]];
    return { style: { height: val === null ? 0 : Math.max(val > 0 ? 2 : 0, Math.min(graphHeight, graphHeight * Math.max(0, val) / max)), backgroundColor: token(val === null || level == null ? '$av-chart-muted' : key === 'rain_amount' ? '$av-rain' : colors[level]) } };
  }
  if (detailTitle && node.type === 'text' && (n.endsWith(' Meaning') || n.endsWith(' source note') || n === 'Heat outlook note' || n === 'Note Text')) return { content: error ? 'Forecast unavailable. Tap here to retry.' : 'Hourly area forecast from Open-Meteo; not a personal measurement.', ...(error ? { onPress: retry } : {}) };
  if (id === 'txTun' && node.type === 'text' && n === 'Heat outlook heading') return { content: 'Feels like outlook' };
  if (id === 'txTun' && node.type === 'text' && n === 'Peak heat index label') return { content: 'Peak feels like' };
  if (id === 'pyuCR' && n === 'Pollutant name' && node.content?.startsWith('PM2.5')) return { content: 'PM2.5' };
  if (id === 'pyuCR' && n === 'Concentration') {
    const block = [...ancestors].reverse().find(item => item.children?.some(child => child.name === 'Pollutant name'));
    const label = block?.children?.find(child => child.name === 'Pollutant name')?.content;
    return { content: label?.startsWith('PM2.5') ? display(valueOf(current, 'pm2_5')) : '—' };
  }
  if (detailTitle && node.type === 'text' && /^(Peak heat index value|Peak UV value|Peak intensity value)$/.test(n) && key) {
    const available = periods.filter(p => valueOf(p, key) !== null);
    const peak = available.reduce<PlanningPeriod | undefined>((best, p) => !best || valueOf(p, key)! > valueOf(best, key)! ? p : best, undefined);
    return { content: peak ? `${display(valueOf(peak, key))}${key === 'apparent_temperature' ? '°C' : key === 'rain_amount' ? ' mm/h' : ''} at ${clock(peak)}` : '—' };
  }
  if (detailTitle && node.type === 'text' && /^At \d\d:00 value$/.test(n) && key) {
    const hour = n.match(/\d\d:00/)?.[0];
    const p = periods.find(item => clock(item) === hour);
    return { content: valueOf(p, key) === null ? '—' : `${display(valueOf(p, key))}${key === 'apparent_temperature' ? '°C' : key === 'rain_amount' ? ' mm/h' : ''}` };
  }
  if (id === 'A1zm7I' && n === 'Warn Title') return { content: data?.warnings.length ? 'Weather warning available' : !data || data.warning_status === 'unavailable' ? 'Warnings unavailable' : 'No active weather warnings' };
  if (id === 'A1zm7I' && n === 'Warn Body') return { content: data?.warnings.length ? `${String((data.warnings[0] as { headline?: string }).headline ?? 'Check BMKG for details.')}${data.warning_status === 'unavailable' ? ' · List may be incomplete.' : ''}` : !data || data.warning_status === 'unavailable' ? 'BMKG warning data could not be checked.' : `BMKG · ${area}` };
  if (id === 'A1zm7I' && n === 'W Time') return { content: '—' };
  if (id === 'A1zm7I' && n === 'W Note') return { content: 'Personal commute forecast is not available.' };
  if (id === 'A1zm7I' && n === 'Level Text') return { content: valueOf(current, 'precipitation_probability') === null ? 'UNAVAILABLE' : `${display(valueOf(current, 'precipitation_probability'))}% CHANCE` };
  if (id === 'A1zm7I' && (n === 'Rain Statement' || n === 'Hourly rain text summary')) return { content: valueOf(current, 'precipitation_probability') === null ? 'Rain forecast unavailable.' : `Rain chance ${display(valueOf(current, 'precipitation_probability'))}% at ${clock(current)}.` };
  if (id === 'A1zm7I' && n === 'Bar' && /Rain chance ·/.test(trail)) {
    const column = [...ancestors].reverse().find(item => item.name?.startsWith('Rain chance ·'));
    const hour = column?.name?.match(/\d\d:\d\d/)?.[0];
    const p = periods.find(item => clock(item) === hour);
    const value = valueOf(p, 'precipitation_probability');
    return { style: { height: value === null ? 0 : Math.min(56, Math.max(0, value * 0.56)), backgroundColor: token('$av-rain') } };
  }
  if (id === 'I4T1y' && n === 'Rain Bar' && /Rain Card/.test(trail)) {
    const col = [...ancestors].reverse().find(item => /^Rain Col \d+$/.test(item.name ?? ''));
    const index = Number(col?.name?.match(/\d+/)?.[0] ?? 0);
    const value = valueOf(periods[index], 'rain_amount');
    return { style: { height: value === null ? 0 : Math.max(value > 0 ? 2 : 0, Math.min(40, value * 4)), backgroundColor: token('$av-rain') } };
  }
  if (id === 'I4T1y' && n === 'Range Start' && /Rain Card/.test(trail)) return { content: clock(periods[0]) };
  if (id === 'I4T1y' && n === 'Range End' && /Rain Card/.test(trail)) return { content: clock(periods[Math.min(9, periods.length - 1)]) };
  if (id === 'I4T1y' && n === 'Rain Fact' && /Rain Card/.test(trail)) return { content: valueOf(current, 'rain_amount') === null ? 'Rain forecast unavailable' : `Rain ${display(valueOf(current, 'rain_amount'))} mm/h at ${clock(current)}` };
  if (id === 'I4T1y' && n === 'Rain Advice' && /Rain Card/.test(trail)) {
    const recommended = options.recommendation?.recommended_period;
    const recommendedDate = recommended ? new Date(recommended.start).toLocaleDateString('en-GB', { weekday: 'short' }) : '';
    return { content: day !== 0 ? 'Recommended time is available for today only.' : options.recommendationLoading ? 'Checking recommended time…' : recommended ? `Suggested: ${recommendedDate} ${localClock(Date.parse(recommended.start))}–${localClock(Date.parse(recommended.end))} · all conditions` : options.recommendationError ? 'Recommended time unavailable.' : options.recommendation?.message ?? 'Recommended time unavailable.' };
  }
  return undefined;
}
