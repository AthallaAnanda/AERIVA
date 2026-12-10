import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Droplets, Sun, Thermometer, Wind } from 'lucide-react-native';
import { forecastDay, referenceAreas } from '../ApiService';
import type { Activity, ForecastValues, LiveOutlookData, Point } from '../ApiService';
import { dayTime, localClock, localDay } from '../domain';
import type { PlannedActivity, ProfileData, Sensitivity } from '../domain';
import { clockRange, plansForDay, planScore, suggestedTimes } from '../design/activityFlow';
import { useLiveForecast } from '../design/liveForecast';
import { Button, colors, Label, Page, Row, styles } from './PivotUI';
import { sports } from './recordingModel';
import type { Sport } from './recordingModel';

const dayMs = 86_400_000;
const shortDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', weekday: 'short', day: 'numeric' });
const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', weekday: 'short' });
const metrics = [
  { key: 'air', title: 'Air quality', unit: ' US AQI', icon: Wind, limit: 150 },
  { key: 'heat', title: 'Feels like', unit: '°C', icon: Thermometer, limit: 45 },
  { key: 'uv', title: 'UV index', unit: '', icon: Sun, limit: 12 },
  { key: 'rainChance', title: 'Rain chance', unit: '%', icon: Droplets, limit: 100 },
] as const;
type Place = { area: string; coordinates?: Point };
type WeatherProps = Place & { token?: string; sport: Sport; priorities?: Sensitivity[]; back: () => void; plan: (day: string) => void };
const isoDay = (day: string) => new Date(dayTime(day, '00:00')).toISOString();

export function WeatherScreen({ area, coordinates, token, sport, priorities = [], back, plan }: WeatherProps) {
  const [offset, select] = useState(0);
  const [quality, setQuality] = useState<keyof ForecastValues>('air');
  const [hour, setHour] = useState<string>();
  const [showRule, setShowRule] = useState(false);
  const dayStart = forecastDay(offset);
  const day = localDay(Date.parse(dayStart));
  const forecast = useLiveForecast(token, area, dayStart, coordinates);
  const periods = forecast.data?.periods.filter(period => localDay(Date.parse(period.start)) === day) ?? [];
  const selected = periods.find(period => period.start === hour) ?? periods[0];
  const first = selected?.values;
  const warnStart = Date.parse(dayStart);
  const warnings = forecast.data?.warnings.filter(warning =>
    Date.parse(warning.effective) < warnStart + dayMs && warnStart < Date.parse(warning.expires)) ?? [];
  const active = metrics.find(metric => metric.key === quality) ?? metrics[0];
  const activity = activityForSport(sport);
  const selectedStart = selected ? Date.parse(selected.start) : NaN;
  const scoped = forecast.loading || forecast.error ? undefined : forecast.data;
  const score = planScore(scoped, selectedStart, selectedStart + 3_600_000, activity, priorities);
  const best = suggestedTimes(scoped, day, 60, activity, priorities)[0];
  return <Page title="Weather & air" subtitle={`${area} · ${sport}`} back={back}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}
      accessibilityLabel="Forecast days" keyboardShouldPersistTaps="handled">
      {Array.from({ length: 7 }, (_, index) => {
        const date = Date.parse(forecastDay(index));
        return <Pressable key={index} accessibilityRole="button" accessibilityLabel={`Forecast ${shortDate.format(date)}`}
          accessibilityState={{ selected: index === offset }} onPress={() => { select(index); setHour(undefined); }}
          style={[s.dateTile, index === offset && s.dateSelected]}>
          <Text style={[s.dateLabel, index === offset && s.dateLight]}>{weekday.format(date)}</Text>
          <Text style={[s.dateNumber, index === offset && s.dateLight]}>{localDay(date).slice(8).replace(/^0/, '')}</Text>
          <View style={[s.dateDot, index === offset && { backgroundColor: colors.yellow }]} />
        </Pressable>;
      })}
    </ScrollView>
    <View style={[s.card, s.hero]}>
      <View style={s.weatherHeadline}><View style={{ flex: 1, gap: 4 }}><Text style={s.kicker}>
        {selected ? `ACTIVITY SCORE · ${localClock(selectedStart)} WIB` : 'ACTIVITY SCORE'}
      </Text><Text style={s.score}>{score ? `${score.score}/100` : '—'}</Text></View>
        {best && <View style={s.best}><Label small>Best window</Label><Text style={s.dateNumber}>{clockRange(best.start, best.end)}</Text></View>}
      </View>
      <Text style={s.aqiHeadline}>{first?.air ?? '—'} US AQI</Text>
      <Label muted small>{first?.pm25 == null ? 'Area forecast, not a personal measurement' : `PM2.5 · ${first.pm25} µg/m³ · Area forecast`}</Label>
      {score && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showRule }} onPress={() => setShowRule(value => !value)}>
        <Label small>{showRule ? 'Hide score breakdown' : 'How this score is calculated'}</Label>
      </Pressable>}
      {score && showRule && <Label muted small>Uses the selected sport, AQI, heat, UV, and rain/BMKG conditions. No score is shown for incomplete periods.</Label>}
    </View>
    {!token && <Label muted>Sign in to load the forecast. Planning is still available.</Label>}
    {forecast.loading && <Label muted>Checking forecast…</Label>}
    {forecast.error && <><Label muted>{periods.length ? 'Last available forecast' : forecast.error.message}</Label>
      <Button secondary onPress={forecast.reload}>Try again</Button></>}
    {!forecast.loading && !forecast.error && token && !periods.length && <Label muted>No hourly forecast for this date.</Label>}
    {!!forecast.data?.generatedAt && <Label muted small>
      {`Open-Meteo data · Checked ${localDay(Date.parse(forecast.data.generatedAt))} ${localClock(Date.parse(forecast.data.generatedAt))} WIB`}
    </Label>}
    <View style={s.grid}>{metrics.map(({ key, title, unit, icon: Icon }) => <Pressable key={key} accessibilityRole="button"
      accessibilityLabel={`Show hourly ${title.toLowerCase()}`} accessibilityState={{ selected: key === quality }}
      onPress={() => setQuality(key)} style={[s.card, s.metric, key === quality && s.selected]}>
      <Icon size={18} color={colors.amber} /><Label muted small>{title}</Label>
      <Label>{first?.[key] == null ? 'Unavailable' : `${first[key]}${unit}`}</Label>
    </Pressable>)}</View>
    <View style={s.weatherHeadline}><Text accessibilityRole="header" style={styles.title}>Hourly outlook</Text>
      {!!periods.length && <Label muted small>Tap any hour</Label>}</View>
    {!!periods.length && <View style={s.card}>
      <View style={s.weatherHeadline}><Text style={s.dateNumber}>{active.title} per hour</Text>
        <Label>{first?.[active.key] == null ? '—' : `${first[active.key]}${active.unit}`}</Label></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={`${active.title} bars`}>
        {periods.map(period => {
          const value = period.values[active.key];
          const focused = period.start === selected?.start;
          return <Pressable key={period.start} style={s.barColumn} accessibilityRole="button"
            accessibilityState={{ selected: focused }} onPress={() => setHour(period.start)}
            accessibilityLabel={`${localClock(Date.parse(period.start))} WIB, ${value == null ? 'unavailable' : `${value}${active.unit}`}`}>
            <Label muted small>{value ?? '—'}</Label>
            <View style={[s.bar, { height: value == null ? 2 : Math.max(3, Math.min(70, value / active.limit * 70)),
              backgroundColor: value == null ? colors.line : focused ? colors.yellow : colors.selected }]} />
            <Label muted small>{localClock(Date.parse(period.start))}</Label>
          </Pressable>;
        })}
      </ScrollView>
      <Label muted small>{`${periods.filter(period => period.values[active.key] != null).length} of ${periods.length} hours available · WIB`}</Label>
    </View>}
    {forecast.data && !forecast.data.warningAvailable && <Label muted small>Official BMKG warnings could not be checked.</Label>}
    {warnings.map(warning => <Row key={`${warning.effective}:${warning.headline}`} title="BMKG warning" subtitle={warning.headline} />)}
    <Button onPress={() => plan(day)}>Plan an activity</Button>
  </Page>;
}

export type PlanSeed = Place & { day?: string; create?: boolean };
type Form = Place & { id?: string; title: string; date: string; time: string; duration: string; sport: Sport; routeId?: string };
type PlanProps = {
  token?: string; seed: PlanSeed; sport: Sport; profile?: ProfileData; recordedPlanIds: string[];
  back: () => void; save: (plan: PlannedActivity, replacing?: string) => void; remove: (id: string) => void;
  record: (plan: PlannedActivity) => void; routines: () => void; notice?: string;
  openEvent: (id: number) => void; removeEvent: (id: number) => void;
  routes: { id: string; title: string }[];
};

export function activityForSport(sport: string): Activity {
  if (['Cycling', 'Indoor cycling'].includes(sport)) return 'Bersepeda';
  if (['Road running', 'Trail running', 'Indoor running'].includes(sport)) return 'Lari';
  if (['Brisk walking', 'Hiking'].includes(sport)) return 'Jalan kaki';
  return 'Aktivitas luar ruang';
}
function dateOf(day: string) { return dayTime(day, '00:00'); }
function interval(form: Form, time = form.time) {
  const start = dayTime(form.date.trim(), time.trim());
  const length = /^\d{1,3}$/.test(form.duration.trim()) ? Number(form.duration) : 0;
  if (!Number.isFinite(start) || length < 5 || length > 720) return null;
  return { start, end: start + length * 60000 };
}
function joinForecast(a?: LiveOutlookData, b?: LiveOutlookData) {
  if (!a) return undefined;
  if (!b) return a;
  const periods = new Map([...b.periods, ...a.periods].map(period => [period.start, period]));
  return { ...a, warnings: [...a.warnings, ...b.warnings], periods: [...periods.values()] };
}
const newForm = (seed: PlanSeed, sport: Sport): Form => ({
  title: '', sport, date: seed.day ?? localDay(), time: '07:00', duration: '30', area: seed.area, coordinates: seed.coordinates,
});

export function PlansScreen({ token, seed, sport, profile, recordedPlanIds, back, save, remove, record, routines, notice,
  openEvent, removeEvent, routes }: PlanProps) {
  const [form, setForm] = useState<Form | null>(() => seed.create ? newForm(seed, sport) : null);
  const [selectedDay, setDay] = useState(seed.day ?? localDay());
  const [calendar, setCalendar] = useState(false);
  const [other, setOther] = useState('');
  const [compare, showCompare] = useState(false);
  const [choose, setChoose] = useState<'area' | 'sport' | 'route'>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState('');
  const change = (change: Partial<Form>) => {
    setForm(current => current && { ...current, ...change });
    setFormError(''); showCompare(false);
  };
  const startWindow = form ? interval(form) : null;
  const altWindow = form ? interval(form, other) : null;
  const wantsNextDay = form && [startWindow, altWindow].some(option => option && localDay(option.end - 1) !== form.date.trim());
  const validDay = form && Number.isFinite(dateOf(form.date.trim()));
  const baseDay = validDay ? isoDay(form.date.trim()) : forecastDay(0);
  const locations = form?.coordinates;
  const today = useLiveForecast(validDay ? token : undefined, form?.area ?? seed.area, baseDay, locations);
  const tomorrow = useLiveForecast(validDay && wantsNextDay ? token : undefined, form?.area ?? seed.area,
    new Date(Date.parse(baseDay) + dayMs).toISOString(), locations);
  const usable = !today.loading && !today.error ? joinForecast(today.data, tomorrow.loading || tomorrow.error ? undefined : tomorrow.data) : undefined;
  const score = (option: ReturnType<typeof interval>) => option && form
    ? planScore(usable, option.start, option.end, activityForSport(form.sport), profile?.preferences?.sensitivity ?? []) : null;
  const first = score(startWindow), second = score(altWindow);
  const same = startWindow && altWindow && startWindow.start === altWindow.start;
  const result = !first || !second || same ? 'Both different times need complete forecasts to compare.'
    : first.score === second.score ? 'Both times have the same forecast score.'
    : `${first.score > second.score ? form?.time : other} WIB has the better forecast score.`;
  const close = () => { setForm(null); setOther(''); showCompare(false); setConfirmDelete(false); setChoose(undefined); setFormError(''); };
  if (form && choose === 'route') return <Page title="Choose a saved route" back={() => setChoose(undefined)}>
    <Row title="No route" onPress={() => { change({ routeId: undefined }); setChoose(undefined); }} />
    {routes.map(route => <Row key={route.id} title={route.title} onPress={() => { change({ routeId: route.id }); setChoose(undefined); }} />)}
    {!routes.length && <Label muted>Save a GPS activity as a private route first.</Label>}
  </Page>;
  if (form && choose) {
    const areas = [...new Set([seed.area, form.area, ...Object.keys(referenceAreas)])];
    return <Page title={choose === 'sport' ? 'Choose a sport' : 'Choose planned area'} back={() => setChoose(undefined)}>
      {(choose === 'sport' ? sports : areas).map(value => <Row key={value} title={value} onPress={() => {
        if (choose === 'sport') change({ sport: value as Sport });
        else change({ area: value, coordinates: value === form.area ? form.coordinates : value === seed.area ? seed.coordinates : undefined });
        setChoose(undefined);
      }} />)}
    </Page>;
  }
  if (form) return <Page title={form.id ? 'Edit plan' : 'Plan an activity'} subtitle={`${form.area} · WIB`} back={close}>
    <Field label="Plan title" value={form.title} set={title => change({ title })} />
    <Row title="Choose a sport" subtitle={form.sport} onPress={() => setChoose('sport')} />
    <Row title="Choose planned area" subtitle={form.area} onPress={() => setChoose('area')} />
    <Row title="Choose a saved route" subtitle={routes.find(route => route.id === form.routeId)?.title ??
      (form.routeId ? 'Saved route unavailable' : 'Optional · plans and recorded tracks stay separate')} onPress={() => setChoose('route')} />
    <Field label="Date (YYYY-MM-DD)" value={form.date} set={date => change({ date })} />
    <Field label="Start time (HH:mm)" value={form.time} set={time => change({ time })} />
    <Field label="Duration in minutes" value={form.duration} set={duration => change({ duration })} />
    {startWindow && <Row title={clockRange(startWindow.start, startWindow.end)}
      subtitle={first ? `Forecast score: ${first.score}/100` : 'No complete forecast. You can still save this plan.'} />}
    <Field label="Alternative start time (HH:mm)" value={other} set={time => { setOther(time); showCompare(false); }} />
    <Button secondary onPress={() => showCompare(true)}>Compare start times</Button>
    {compare && <View style={s.card}><Label>{result}</Label>
      <Label muted small>{`First: ${first?.score ?? 'unavailable'} · Alternative: ${second?.score ?? 'unavailable'}`}</Label></View>}
    <Label muted small>Scores compare forecasts, not whether exercising is safe.</Label>
    {!!formError && <Text accessibilityRole="alert" style={s.error}>{formError}</Text>}
    {!!notice && <Text accessibilityRole="alert" style={s.error}>{notice}</Text>}
    <Button onPress={() => {
      if (!startWindow || startWindow.start < Date.now() || form.title.trim().length > 100) {
        setFormError('Enter a future WIB date and start time, a duration of 5–720 minutes, and a title of at most 100 characters.'); return;
      }
      save({ id: form.id ?? `pivot-plan:${startWindow.start}:${Date.now()}`, title: form.title.trim() || form.sport,
        sport: form.sport, activity: activityForSport(form.sport), city: form.area.includes('Bandung') ? 'Bandung'
          : form.area.includes('Surabaya') ? 'Surabaya' : 'Jakarta', area: form.area, coordinates: form.coordinates,
        routeId: form.routeId, ...startWindow }, form.id);
      setDay(form.date.trim()); close();
    }}>{form.id ? 'Save changes' : 'Save plan'}</Button>
    {form.id && (confirmDelete ? <>
      <Label muted>Delete this plan? Recorded activities will stay in History.</Label>
      <Button danger onPress={() => { remove(form.id!); close(); }}>Delete plan</Button>
      <Button secondary onPress={() => setConfirmDelete(false)}>Keep plan</Button>
    </> : <Button danger onPress={() => setConfirmDelete(true)}>Delete plan…</Button>)}
  </Page>;
  const days = Array.from({ length: calendar ? 7 : 1 }, (_, index) => localDay(dateOf(selectedDay) + index * dayMs));
  const rows = days.flatMap(day => plansForDay(profile, day))
    .filter(row => !recordedPlanIds.includes(row.id));
  const events = (profile?.calendarEvents ?? []).filter(event => days.includes(localDay(event.start))).sort((a, b) => a.start - b.start);
  return <Page title={calendar ? 'Training calendar' : 'Saved plans'} subtitle={`${selectedDay} · WIB`} back={back}>
    <Button onPress={() => setForm(newForm({ ...seed, day: selectedDay }, sport))}>New plan</Button>
    <Button secondary onPress={() => setCalendar(!calendar)}>{calendar ? 'Show selected day' : 'Show 7-day calendar'}</Button>
    <View style={[s.chips, { flexWrap: 'wrap' }]}>
      <Button secondary onPress={() => setDay(localDay(dateOf(selectedDay) - dayMs))}>Previous day</Button>
      <Button secondary onPress={() => setDay(localDay(dateOf(selectedDay) + dayMs))}>Next day</Button>
    </View>
    {!rows.length && !events.length && <Label muted>No plans for this period.</Label>}
    {rows.map(row => <View key={row.id} style={s.card}>
      <Row title={row.title ?? row.sport ?? row.activity}
        subtitle={`${localDay(row.start)} · ${clockRange(row.start, row.end)} WIB · ${row.area ?? seed.area}`}
        onPress={row.routineId ? undefined : () => setForm({ id: row.id, area: row.area ?? seed.area, coordinates: row.coordinates,
          title: row.title ?? '', sport: sports.find(value => value === row.sport) ?? sport, routeId: row.routeId,
          date: localDay(row.start), time: localClock(row.start), duration: String(Math.round((row.end - row.start) / 60000)) })} />
      <Button secondary onPress={() => record(row)}>Prepare to record plan</Button>
    </View>)}
    {events.map(event => <View key={`event:${event.id}`} style={s.card}>
      <Row title={event.title} subtitle={`LocalLoop · ${localDay(event.start)} · ${clockRange(event.start, event.end)} WIB`}
        onPress={() => openEvent(event.id)} />
      <Label muted small>Saved schedule. Check LocalLoop for updates.</Label>
      <Button secondary onPress={() => removeEvent(event.id)}>Remove event from calendar</Button>
    </View>)}
    <Row title="Manage recurring routines" onPress={routines} />
    {!!notice && <Text accessibilityRole="alert" style={s.error}>{notice}</Text>}
  </Page>;
}

function Field({ label, value, set }: { label: string; value: string; set: (value: string) => void }) {
  return <View style={{ gap: 4 }}><Label muted small>{label}</Label>
    <TextInput accessibilityLabel={label} value={value} onChangeText={set} style={s.input} /></View>;
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.canvas, borderRadius: 16, borderColor: colors.line, borderWidth: 1, padding: 12, gap: 8 },
  hero: { padding: 16, borderRadius: 22, gap: 8 },
  weatherHeadline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  kicker: { color: colors.muted, fontSize: 11, letterSpacing: 0.7, fontFamily: 'Inter_800ExtraBold' },
  score: { color: colors.ink, fontSize: 46, letterSpacing: -2, fontFamily: 'Inter_900Black' },
  aqiHeadline: { fontFamily: 'Inter_800ExtraBold', color: colors.ink, fontSize: 19 },
  best: { backgroundColor: colors.surface, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 8, gap: 1 },
  dateTile: { minWidth: 44, minHeight: 64, borderRadius: 16, gap: 2, backgroundColor: colors.surface,
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 },
  dateSelected: { backgroundColor: colors.ink },
  dateLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: colors.muted },
  dateNumber: { fontFamily: 'Inter_800ExtraBold', fontSize: 16, color: colors.ink },
  dateLight: { color: colors.canvas },
  dateDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.line },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
    backgroundColor: colors.surface, borderRadius: 14 },
  selected: { backgroundColor: colors.warm, borderColor: colors.amber, borderWidth: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: { flexGrow: 1, flexBasis: '46%' },
  barColumn: { width: 52, minHeight: 108, justifyContent: 'flex-end', alignItems: 'center', gap: 3 },
  bar: { width: 22, borderRadius: 5 },
  input: { minHeight: 48, backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: colors.ink },
  error: { color: colors.danger },
});
