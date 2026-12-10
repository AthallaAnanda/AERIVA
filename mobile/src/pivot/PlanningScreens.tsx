import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ArrowLeft, BarChart2, Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock, Droplets, MapPin, SlidersHorizontal, Sun, Thermometer, Wind } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { forecastDay, referenceAreas } from '../ApiService';
import type { Activity, ForecastValues, LiveOutlookData, Point } from '../ApiService';
import { dayTime, localClock, localDay } from '../domain';
import type { PlannedActivity, ProfileData, Sensitivity } from '../domain';
import { clockRange, dateLabel, plansForDay, planScore, suggestedTimes } from '../design/activityFlow';
import { useLiveForecast } from '../design/liveForecast';
import { Button, colors, Field, Label, Note, Page, Row, styles } from './PivotUI';
import { sports } from './recordingModel';
import type { SavedActivity, Sport } from './recordingModel';
import { weekWindow } from './training';
import { StravaShoeIcon } from './StravaIcons';

const dayMs = 86_400_000;
const shortDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', weekday: 'short', day: 'numeric' });
const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', weekday: 'short' });
const metrics = [
  { key: 'air', title: 'Air quality', tab: 'AQI', unit: ' US AQI', icon: Wind, limit: 150, tint: '#755400', surface: '#FFF4D9' },
  { key: 'heat', title: 'Feels like', tab: 'Feels like', unit: '°C', icon: Thermometer, limit: 45, tint: '#863900', surface: '#FFF2E5' },
  { key: 'uv', title: 'UV index', tab: 'UV', unit: '', icon: Sun, limit: 12, tint: '#61419A', surface: '#F3F0FA' },
  { key: 'rainChance', title: 'Rain chance', tab: 'Rain', unit: '%', icon: Droplets, limit: 100, tint: '#155982', surface: '#EDF5FB' },
] as const;
const factorLabels = { air: 'Air quality', heat: 'Feels like', uv: 'UV index', rain: 'Rain' };
const scoreTones = [
  { label: 'Favorable', tint: colors.good, surface: '#EAF4EC' },
  { label: 'Moderate', tint: colors.amber, surface: colors.warm },
  { label: 'Caution', tint: '#863900', surface: '#FFF2E5' },
  { label: 'High caution', tint: colors.danger, surface: colors.dangerBg },
];
type Place = { area: string; coordinates?: Point };
type WeatherProps = Place & { token?: string; sport: Sport; priorities?: Sensitivity[]; back: () => void; plan: (day: string) => void };
const isoDay = (day: string) => new Date(dayTime(day, '00:00')).toISOString();

export function WeatherScreen({ area, coordinates, token, sport, priorities = [], back, plan }: WeatherProps) {
  const compact = useWindowDimensions().width < 375;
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
  const scoreTone = score && scoreTones[score.level];
  const metricValue = (key: typeof metrics[number]['key'], unit: string) => {
    const value = first?.[key];
    return value == null ? `—${unit}` : `${value}${unit}`;
  };
  return <Page title="Weather & air" subtitle={`${area} · ${sport}`} back={back} inlineHeader>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.chips, compact && s.compactChips]}
      accessibilityRole="tablist" accessibilityLabel="Forecast days" keyboardShouldPersistTaps="handled">
      {Array.from({ length: 7 }, (_, index) => {
        const date = Date.parse(forecastDay(index));
        return <Pressable key={index} accessibilityRole="tab" accessibilityLabel={`Forecast ${shortDate.format(date)}`}
          aria-selected={index === offset} accessibilityState={{ selected: index === offset }} onPress={() => { select(index); setHour(undefined); }}
          style={[s.dateTile, index === offset && s.dateSelected]}>
          <Text style={[s.dateLabel, index === offset && s.dateLight]}>{weekday.format(date)}</Text>
          <Text style={[s.dateNumber, index === offset && s.dateLight]}>{localDay(date).slice(8).replace(/^0/, '')}</Text>
          <View style={[s.dateDot, index === offset && { backgroundColor: colors.yellow }]} />
        </Pressable>;
      })}
    </ScrollView>
    {score && scoreTone && <View style={[s.card, s.hero]}>
      <View style={s.weatherHeadline}><View style={{ flexGrow: 1, gap: 4 }}><Text style={s.kicker}>
        {`ACTIVITY SCORE · ${localClock(selectedStart)} WIB`}
      </Text><View style={s.scoreLine}>
        <Text style={s.score}>{score.score}</Text><Text style={s.scoreDenom}>/100</Text>
        <View style={[s.scoreBadge, { backgroundColor: scoreTone.surface }]}>
          <Text style={[styles.flowLabel, { color: scoreTone.tint }]}>{scoreTone.label}</Text>
        </View>
      </View></View>
        {best && <View style={s.best}><Label small>Best window</Label><Text style={styles.flowLabel}>{clockRange(best.start, best.end)}</Text></View>}
      </View>
      <Label muted small>{score.primary.length ? `Main factor: ${score.primary.map(key => factorLabels[key].toLowerCase()).join(', ')}.`
        : 'No weather or air factor lowered this score.'}</Label>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showRule }} aria-expanded={showRule}
        style={s.formulaToggle} onPress={() => setShowRule(value => !value)}>
        <Text style={styles.flowLabel}>{showRule ? 'Hide score breakdown' : 'How this score is calculated'}</Text>
        {showRule ? <ChevronUp size={15} color={colors.muted} /> : <ChevronDown size={15} color={colors.muted} />}
      </Pressable>
      {showRule && <View style={s.formula}>
        <Label muted small>Levels 0–3 map to 100, 70, 40, and 10, weighted for the selected sport. Severe factors cap the score.</Label>
        {score.readings.map(({ name, level, weight }) => <View key={name} style={s.weatherHeadline}>
          <Text style={styles.flowLabel}>{factorLabels[name]}</Text><Label muted small>{`Level ${level} · Weight ${weight}`}</Label>
        </View>)}
      </View>}
    </View>}
    {!token && <Note>Sign in to load the forecast. Planning is still available.</Note>}
    {forecast.loading && <Note>Checking forecast…</Note>}
    {forecast.error && <><Note error>{periods.length ? 'Last available forecast' : forecast.error.message}</Note>
      <Button secondary onPress={forecast.reload}>Try again</Button></>}
    {!forecast.loading && !forecast.error && token && !periods.length && <Note>No hourly forecast for this date.</Note>}
    <View style={s.weatherHeadline}><Text accessibilityRole="header" style={styles.title}>Hourly outlook</Text>
      {!!periods.length && <Label muted small>Tap any hour</Label>}</View>
    <View style={s.grid} accessibilityRole="tablist" accessibilityLabel="Forecast metrics">
      {metrics.map(({ key, title, tab }) => <Pressable key={key} accessibilityRole="tab"
        accessibilityLabel={`Show hourly ${title.toLowerCase()}`} aria-selected={key === quality}
        accessibilityState={{ selected: key === quality }} onPress={() => setQuality(key)}
        style={[s.metricTab, key === quality && s.dateSelected]}>
        <Text style={[s.dateLabel, key === quality && s.dateLight]}>{tab}</Text>
      </Pressable>)}
    </View>
    <View style={[s.card, s.hero]}>
      <View style={s.weatherHeadline}>
        <View style={s.metricHeading}><active.icon size={16} color={active.tint} /><Text style={styles.flowLabel}>{active.title}</Text></View>
        <Text accessibilityLiveRegion="polite" style={s.metricNumber}>{metricValue(active.key, active.unit)}</Text>
      </View>
      {!!periods.length && <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.grid} accessibilityLabel={`${active.title} bars`}>
        {periods.map(period => {
          const value = period.values[active.key];
          const focused = period.start === selected?.start;
          const recommended = Date.parse(period.start) === best?.start;
          return <Pressable key={period.start} style={s.barColumn} accessibilityRole="button"
            aria-pressed={focused} onPress={() => setHour(period.start)}
            accessibilityLabel={`${localClock(Date.parse(period.start))} WIB, ${value == null ? 'unavailable' : `${value}${active.unit}`}`}>
            <View style={s.barTrack}>
              <View style={[s.bar, { height: value == null ? 0 : Math.max(3, Math.min(80, value / active.limit * 80)),
                backgroundColor: focused ? colors.ink : recommended ? colors.good : active.tint,
                opacity: focused ? 1 : recommended ? 0.75 : 0.45 }]} />
            </View>
            <Label muted small>{localClock(Date.parse(period.start))}</Label>
          </Pressable>;
        })}
      </ScrollView>}
      <Label muted small>{periods.length ? `${periods.filter(period => period.values[active.key] != null).length} of ${periods.length} hours available · WIB`
        : 'No readings to show'}</Label>
    </View>
    {selected && <>
      <Text accessibilityRole="header" style={styles.title}>{`Conditions at ${localClock(selectedStart)} WIB`}</Text>
      <View style={s.grid}>{metrics.map(({ key, title, unit, icon: Icon, tint, surface }) => <View key={key} style={[s.card, s.metric]}>
        <View style={s.metricHeading}><View style={[s.metricIcon, { backgroundColor: surface }]}><Icon size={15} color={tint} /></View>
          <Text style={styles.flowBody}>{title}</Text></View>
        <Text style={s.metricNumber}>{metricValue(key, unit)}</Text>
        {key === 'air' && first?.pm25 != null && <Label muted small>{`PM2.5 · ${first.pm25} µg/m³`}</Label>}
      </View>)}</View>
    </>}
    {!!forecast.data?.generatedAt && <Label muted small>
      {`Open-Meteo data · Checked ${localDay(Date.parse(forecast.data.generatedAt))} ${localClock(Date.parse(forecast.data.generatedAt))} WIB · Area forecast, not a personal measurement`}
    </Label>}
    {forecast.data && !forecast.data.warningAvailable && <Label muted small>Official BMKG warnings could not be checked.</Label>}
    {warnings.map(warning => <Row key={`${warning.effective}:${warning.headline}`} title="BMKG warning" subtitle={warning.headline} />)}
    <Button onPress={() => plan(day)}>Plan an activity</Button>
  </Page>;
}

export type PlanSeed = Place & { day?: string; create?: boolean; calendar?: boolean };
type Form = Place & { id?: string; title: string; date: string; time: string; duration: string; sport: Sport; routeId?: string };
type PlanProps = {
  token?: string; seed: PlanSeed; sport: Sport; profile?: ProfileData; history: SavedActivity[];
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
const plannerDurations = [30, 45, 60] as const;
type PlannerConfig = Place & { date: string; sport: Sport; duration: number };
type Slot = ReturnType<typeof suggestedTimes>[number];

function PlanActivity({ config, firstDay, options, selected, pick, selectDate, durations, openSport, openArea, openSaved, savedCount, back,
  custom, save, status, forecast, error }: {
  config: PlannerConfig; firstDay: string; options: Slot[]; selected?: Slot; pick: (start: number) => void; selectDate: (day: number) => void;
  durations: (minutes: number) => void; openSport: () => void; openArea: () => void; openSaved: () => void; savedCount: number;
  back: () => void; custom: () => void; save: () => void; status: string; forecast?: LiveOutlookData; error?: string;
}) {
  const insets = useSafeAreaInsets();
  const compact = useWindowDimensions().width < 375;
  const [expanded, expand] = useState(false);
  const reading = selected && forecast?.periods.find(period => Date.parse(period.start) === selected.start)?.values;
  return <View style={p.root}>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[p.content, { paddingTop: Math.max(insets.top, 16) + 10 }]}>
      <View style={p.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={back}
          style={({ pressed }) => [p.back, pressed && styles.pressed]}><ArrowLeft size={19} color={colors.ink} /></Pressable>
        <Text accessibilityRole="header" style={p.title}>Plan activity</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Saved plans, ${savedCount}`} onPress={openSaved}
          style={({ pressed }) => [p.savedPill, pressed && styles.pressed]}>
          <Calendar size={15} color={colors.ink} /><Text style={p.configValue}>{savedCount}</Text>
        </Pressable>
      </View>
      <PlanDateStrip date={config.date} anchor={firstDay} compact={compact} select={day => { expand(false); selectDate(day); }} />
      <View style={p.configCard}>
        <View style={p.configTop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose activity" accessibilityHint={config.sport}
            onPress={openSport} style={({ pressed }) => [p.activityCell, pressed && styles.pressed]}>
            <Text style={p.configLabel}>Activity</Text>
            <View style={p.activityValue}>
              <StravaShoeIcon size={16} color={colors.ink} strokeWidth={2} />
              <Text style={[p.configValue, p.flex]} numberOfLines={1}>{config.sport}</Text>
              <ChevronDown size={14} color={colors.muted} />
            </View>
          </Pressable>
          <View style={p.configVertical} />
          <View style={p.durationCell}>
            <Text style={p.configLabel}>Duration</Text>
            <View style={p.durationRow} accessibilityRole="radiogroup" accessibilityLabel="Plan duration">
              {plannerDurations.map(minutes => <Pressable key={minutes} accessibilityRole="radio" accessibilityLabel={`${minutes} minutes`}
                aria-checked={config.duration === minutes} accessibilityState={{ checked: config.duration === minutes }}
                hitSlop={{ top: 4, bottom: 4 }} onPress={() => { expand(false); durations(minutes); }} style={p.durationHit}>
                <Text style={[p.durationPill, compact && p.durationCompact, config.duration === minutes && p.durationSelected]}>{minutes}m</Text>
              </Pressable>)}
            </View>
          </View>
        </View>
        <View style={p.divider} />
        <Pressable accessibilityRole="button" accessibilityLabel="Choose planned area" accessibilityHint={config.area} onPress={openArea}
          style={({ pressed }) => [p.areaRow, pressed && styles.pressed]}>
          <MapPin size={16} color={colors.muted} />
          <View style={p.flex}><Text style={p.configLabel}>Planned area</Text><Text style={p.configValue}>{config.area}</Text></View>
          <Text style={p.change}>Change</Text>
        </Pressable>
      </View>
      <View style={p.chooseHeader}>
        <Text accessibilityRole="header" style={p.chooseTitle}>Choose a time</Text><Text style={p.configLabel}>Time score</Text>
      </View>
      <View style={p.slots} accessibilityRole="radiogroup" accessibilityLabel="Suggested start times">
        {options.map((slot, index) => {
          const checked = selected?.start === slot.start;
          const tone = scoreTones[slot.score.level];
          const heading = clockRange(slot.start, slot.end);
          const reason = index === 0 ? 'Highest forecast score for this day'
            : slot.score.primary.map(key => factorLabels[key]).join(' · ') || 'Favorable forecast indicators';
          return <Pressable key={slot.start} accessibilityRole="radio" accessibilityLabel={heading}
            accessibilityHint={`${index === 0 ? 'Recommended. ' : ''}Score ${slot.score.score} out of 100. ${reason}.`}
            aria-checked={checked} accessibilityState={{ checked }} onPress={() => { expand(false); pick(slot.start); }}
            style={({ pressed }) => [p.slot, checked && p.slotSelected, pressed && styles.pressed]}>
            <View style={[p.radio, checked && p.radioChecked]}>{checked && <Check size={12} color={colors.canvas} strokeWidth={3} />}</View>
            <View style={p.slotCopy}>
              {index === 0 && <Text style={p.recommended}>Recommended</Text>}
              <Text style={p.slotTime}>{heading.replace('–', ' – ')}</Text>
              <Text style={p.slotReason}>{reason}</Text>
            </View>
            <View style={p.slotRight}>
              <Text style={p.slotScore}>{slot.score.score}<Text style={p.denominator}>/100</Text></Text>
              <Text style={[p.level, { color: tone.tint, backgroundColor: tone.surface }]}>{slot.score.level === 0 ? 'Good' : tone.label}</Text>
            </View>
          </Pressable>;
        })}
      </View>
      {!options.length && <Note>{status}</Note>}
      <View style={p.extra}>
        {selected && <>
          <Pressable accessibilityRole="button" aria-expanded={expanded} accessibilityState={{ expanded }}
            onPress={() => expand(value => !value)} style={p.extraRow}>
            <BarChart2 size={16} color={colors.ink} /><Text style={[p.configValue, p.flex]}>{`View score details (${localClock(selected.start)})`}</Text>
            {expanded ? <ChevronUp size={15} color={colors.muted} /> : <ChevronDown size={15} color={colors.muted} />}
          </Pressable>
          {expanded && <View style={p.breakdown}>
            {selected.score.readings.map(({ name, level, weight }) => <View key={name} style={p.breakdownRow}>
              <Text style={p.configValue}>{factorLabels[name]}</Text><Text style={p.configLabel}>{`Level ${level} · Weight ${weight}`}</Text>
            </View>)}
            {reading && <Text style={p.configLabel}>
              {`${reading.air ?? '—'} US AQI · ${reading.heat ?? '—'}°C · UV ${reading.uv ?? '—'} · Rain ${reading.rainChance ?? '—'}% at start`}
            </Text>}
          </View>}
          <View style={p.divider} />
        </>}
        <Pressable accessibilityRole="button" onPress={custom} style={p.extraRow}>
          <SlidersHorizontal size={16} color={colors.ink} /><Text style={[p.configValue, p.flex]}>Check another time</Text>
          <ChevronRight size={15} color={colors.muted} />
        </Pressable>
      </View>
    </ScrollView>
    <View style={[p.footer, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <Text style={p.safety}>Time scores compare forecasts, not safety.</Text>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !selected }} disabled={!selected} onPress={save}
        style={({ pressed }) => [p.save, (!selected || pressed) && styles.pressed]}>
        <Clock size={17} color={colors.ink} /><Text style={p.saveText}>Save plan</Text>
      </Pressable>
    </View>
  </View>;
}

function PlanDateStrip({ date, anchor, compact, select }: { date: string; anchor: string; compact: boolean; select: (at: number) => void }) {
  const now = dateOf(localDay());
  const base = dateOf(anchor);
  const first = base < now || base >= now + 7 * dayMs ? base : now;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist"
    accessibilityLabel="Choose plan day" style={p.dateOuter} contentContainerStyle={[p.dateInner, compact && p.dateCompact]}>
    {Array.from({ length: 7 }, (_, index) => {
      const day = first + dayMs * index;
      const key = localDay(day);
      const active = key === date;
      return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={`Plan ${shortDate.format(day)}`}
        aria-selected={active} accessibilityState={{ selected: active }} onPress={() => select(day)}
        style={({ pressed }) => [p.date, compact && p.dateNarrow, active && p.dateSelected, pressed && styles.pressed]}>
        <Text style={[p.configLabel, active && p.dateLight]}>{weekday.format(day)}</Text>
        <Text style={[p.day, active && p.dateLight]}>{Number(key.slice(8))}</Text>
        <View style={[p.dateDot, active && p.dateDotSelected]} />
      </Pressable>;
    })}
  </ScrollView>;
}

export function PlansScreen({ token, seed, sport, profile, history, back, save, remove, record, routines, notice,
  openEvent, removeEvent, routes }: PlanProps) {
  const [planner, setPlanner] = useState(Boolean(seed.create));
  const [visitedPlanner, setVisitedPlanner] = useState(Boolean(seed.create));
  const [config, setConfig] = useState<PlannerConfig>(() => ({
    area: seed.area, coordinates: seed.coordinates, date: seed.day ?? localDay(), sport, duration: 30,
  }));
  const [plannerAnchor, setPlannerAnchor] = useState(seed.day ?? localDay());
  const [slotStart, setSlotStart] = useState<number>();
  const [form, setForm] = useState<Form | null>(null);
  const [selectedDay, setDay] = useState(seed.day ?? localDay());
  const [calendar, setCalendar] = useState(Boolean(seed.calendar));
  const [detail, setDetail] = useState<PlannedActivity>();
  const [other, setOther] = useState('');
  const [compare, showCompare] = useState(false);
  const [choose, setChoose] = useState<'area' | 'sport' | 'route'>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState('');
  const changeConfig = (value: Partial<PlannerConfig>) => {
    setConfig(current => ({ ...current, ...value }));
    setSlotStart(undefined); setFormError('');
  };
  const change = (change: Partial<Form>) => {
    setForm(current => current && { ...current, ...change });
    setFormError(''); showCompare(false);
  };
  const startWindow = form ? interval(form) : null;
  const altWindow = form ? interval(form, other) : null;
  const wantsNextDay = form && [startWindow, compare && altWindow].some(option => option && localDay(option.end - 1) !== form.date.trim());
  const draftPlace = form ?? (planner ? config : undefined);
  const forecastDate = draftPlace?.date.trim();
  const validDay = Boolean(forecastDate && Number.isFinite(dateOf(forecastDate)));
  const baseDay = validDay ? isoDay(forecastDate!) : forecastDay(0);
  const forecastArea = draftPlace?.area ?? seed.area;
  const today = useLiveForecast(validDay ? token : undefined, forecastArea, baseDay, draftPlace?.coordinates);
  const tomorrow = useLiveForecast(validDay && wantsNextDay ? token : undefined, forecastArea,
    new Date(Date.parse(baseDay) + dayMs).toISOString(), draftPlace?.coordinates);
  const usable = !today.loading && !today.error ? joinForecast(today.data, tomorrow.loading || tomorrow.error ? undefined : tomorrow.data) : undefined;
  const priorities = profile?.preferences?.sensitivity ?? [];
  const score = (option: ReturnType<typeof interval>) => option && form
    ? planScore(usable, option.start, option.end, activityForSport(form.sport), priorities) : null;
  const first = score(startWindow), second = score(altWindow);
  const same = startWindow && altWindow && startWindow.start === altWindow.start;
  const result = !first || !second || same ? 'Both different times need complete forecasts to compare.'
    : first.score === second.score ? 'Both times have the same forecast score.'
    : `${first.score > second.score ? form?.time : other} WIB has the better forecast score.`;
  const close = () => { setForm(null); setOther(''); showCompare(false); setConfirmDelete(false); setChoose(undefined); setFormError(''); };
  const commit = (draft: Form, window: ReturnType<typeof interval>) => {
    if (!window || window.start < Date.now() || draft.title.trim().length > 100) {
      setFormError('Enter a future WIB date and start time, a duration of 5–720 minutes, and a title of at most 100 characters.');
      return;
    }
    save({ id: draft.id ?? `pivot-plan:${window.start}:${Date.now()}`, title: draft.title.trim() || draft.sport,
      sport: draft.sport, activity: activityForSport(draft.sport), city: draft.area.includes('Bandung') ? 'Bandung'
        : draft.area.includes('Surabaya') ? 'Surabaya' : 'Jakarta', area: draft.area, coordinates: draft.coordinates,
      routeId: draft.routeId, start: window.start, end: window.end }, draft.id);
    setDay(draft.date.trim()); setCalendar(false); setDetail(undefined); setPlanner(false); close();
  };
  if (form && choose === 'route') return <Page title="Choose a saved route" back={() => setChoose(undefined)}>
    <Row title="No route" onPress={() => { change({ routeId: undefined }); setChoose(undefined); }} />
    {routes.map(route => <Row key={route.id} title={route.title} onPress={() => { change({ routeId: route.id }); setChoose(undefined); }} />)}
    {!routes.length && <Label muted>Save a GPS activity as a private route first.</Label>}
  </Page>;
  if (draftPlace && (choose === 'sport' || choose === 'area')) {
    const areas = [...new Set([seed.area, draftPlace.area, ...Object.keys(referenceAreas)])];
    const current = choose === 'sport' ? draftPlace.sport : draftPlace.area;
    return <Page title={choose === 'sport' ? 'Choose activity' : 'Choose planned area'} back={() => setChoose(undefined)}>
      <View accessibilityRole="radiogroup" style={{ gap: 12 }}>
        {(choose === 'sport' ? sports : areas).map(value => <Row key={value} title={value} selected={current === value} onPress={() => {
          const patch = choose === 'sport' ? { sport: value as Sport } : {
            area: value, coordinates: value === draftPlace.area ? draftPlace.coordinates : value === seed.area ? seed.coordinates : undefined,
          };
          if (form) change(patch); else changeConfig(patch);
          setChoose(undefined);
        }} />)}
      </View>
    </Page>;
  }
  if (form && compare && startWindow) return <Page title="Compare start times"
    subtitle={`${dateLabel(form.date.trim())} · ${form.area} · ${form.duration} min · WIB`} back={() => showCompare(false)}>
    <Field label="Alternative start time (HH:mm)" value={other} placeholder="17:00" onChangeText={setOther} />
    <Row title={clockRange(startWindow.start, startWindow.end)} subtitle={first ? `Score ${first.score}/100` : 'No complete forecast'} />
    <Row title={altWindow ? clockRange(altWindow.start, altWindow.end) : 'Alternative window'}
      subtitle={second ? `Score ${second.score}/100` : 'No complete forecast'} />
    <Note>{result}</Note>
    {altWindow && altWindow.start !== startWindow.start && <Button onPress={() => change({ time: other.trim() })}>{`Use ${other.trim()}`}</Button>}
    <Button secondary onPress={() => showCompare(false)}>Keep original time</Button>
  </Page>;
  if (form) {
    return <Page title={form.id ? 'Edit plan' : 'Check another time'} subtitle="Enter a custom start time and compare its score." back={close}>
      <Field label="Plan title" placeholder="Easy run" value={form.title} onChangeText={title => change({ title })} />
      <Row title="Choose a sport" subtitle={form.sport} onPress={() => setChoose('sport')} />
      <Field label="Date (YYYY-MM-DD)" value={form.date} onChangeText={date => change({ date })} />
      <Field label="Start time (HH:mm)" value={form.time} onChangeText={time => change({ time })} />
      <Field label="Duration in minutes" keyboardType="number-pad" value={form.duration} onChangeText={duration => change({ duration })} />
      <Row title="Choose planned area" subtitle={form.area} onPress={() => setChoose('area')} />
      <Row title="Choose a saved route" subtitle={routes.find(route => route.id === form.routeId)?.title ??
        (form.routeId ? 'Saved route unavailable' : 'Optional · plans and recorded tracks stay separate')} onPress={() => setChoose('route')} />
      {startWindow && <Row title={clockRange(startWindow.start, startWindow.end)}
        subtitle={first ? `Forecast score: ${first.score}/100` : 'No complete forecast. You can still save this plan.'} />}
      <Button secondary onPress={() => {
        if (!startWindow) { setFormError('Enter a valid date, start time, and duration before comparing.'); return; }
        if (!other) setOther(form.time.trim() === '07:00' ? '17:00' : '07:00');
        setFormError(''); showCompare(true);
      }}>Compare start times</Button>
      <Note>Scores compare forecasts, not whether exercising is safe.</Note>
      {!!formError && <Text accessibilityRole="alert" style={s.error}>{formError}</Text>}
      {!!notice && <Text accessibilityRole="alert" style={s.error}>{notice}</Text>}
      <Button onPress={() => commit(form, startWindow)}>{form.id ? 'Save changes' : 'Save plan'}</Button>
    </Page>;
  }
  if (planner) {
    const options = suggestedTimes(usable, config.date, config.duration, activityForSport(config.sport), priorities, Date.now(), true);
    const selected = options.find(slot => slot.start === slotStart) ?? options[0];
    const editable = (): Form => {
      const nextMinute = Math.ceil(Date.now() / 60000) * 60000;
      const later = !selected && config.date === localDay() && localClock(Date.now()) >= '07:00';
      return { ...config, title: config.sport, duration: String(config.duration),
        date: later ? localDay(nextMinute) : config.date, time: selected ? localClock(selected.start) : later ? localClock(nextMinute) : '07:00' };
    };
    return <PlanActivity key={`${config.area}:${config.sport}`} firstDay={plannerAnchor} {...{ config, options, selected, back }}
      pick={start => { setSlotStart(start); setFormError(''); }} selectDate={day => changeConfig({ date: localDay(day) })}
      durations={duration => changeConfig({ duration })} openSport={() => setChoose('sport')} openArea={() => setChoose('area')}
      openSaved={() => { setPlanner(false); setCalendar(false); }}
      savedCount={profile?.plans?.length ?? 0} forecast={usable} error={formError || notice}
      status={today.loading ? 'Checking forecast…' : today.error?.message ?? 'No complete forecast windows for this date. You can still plan a custom time.'}
      custom={() => { setFormError(''); setForm(editable()); }}
      save={() => { if (selected) commit(editable(), selected); }} />;
  }
  const recorded = (row: PlannedActivity) => history.some(activity => activity.planId === row.id)
    || Boolean(profile?.sessions.some(activity => activity.planId === row.id));
  if (detail && confirmDelete) return <Page title="Delete this plan?"
    subtitle={`“${detail.title ?? detail.sport ?? detail.activity}” will be removed. Recorded activities stay in History.`}
    back={() => setConfirmDelete(false)}>
    <Button danger onPress={() => { remove(detail.id); setDetail(undefined); setConfirmDelete(false); }}>Delete plan</Button>
    <Button secondary onPress={() => setConfirmDelete(false)}>Keep plan</Button>
  </Page>;
  if (detail) return <Page title={detail.title ?? detail.sport ?? detail.activity}
    subtitle={`${dateLabel(localDay(detail.start))} · ${clockRange(detail.start, detail.end)} WIB`} back={() => setDetail(undefined)}>
    <Row title="Activity" subtitle={detail.sport ?? detail.activity} />
    <Row title="Planned area" subtitle={detail.area ?? seed.area} />
    <Row title="Route" subtitle={routes.find(route => route.id === detail.routeId)?.title ?? (detail.routeId ? 'Saved route unavailable' : 'Open route')} />
    {recorded(detail) ? <Note>Recorded. Find the saved session in Activity History.</Note>
      : <Button onPress={() => record(detail)}>Prepare to record plan</Button>}
    {!detail.routineId && <>
      <Button secondary onPress={() => setForm({ id: detail.id, area: detail.area ?? seed.area,
        coordinates: detail.coordinates, title: detail.title ?? '', sport: sports.find(value => value === detail.sport) ?? sport,
        routeId: detail.routeId, date: localDay(detail.start), time: localClock(detail.start),
        duration: String(Math.round((detail.end - detail.start) / 60000)) })}>Edit plan</Button>
      <Button danger onPress={() => setConfirmDelete(true)}>Delete plan</Button>
    </>}
  </Page>;
  const week = weekWindow(dateOf(selectedDay));
  const days = Array.from({ length: 7 }, (_, index) => localDay(week.start + index * dayMs));
  const saved = profile?.plans ?? [];
  const rows = [...(calendar
    ? [...saved.filter(row => row.start >= week.start && row.start < week.end),
      ...days.flatMap(day => plansForDay(profile, day).filter(row => row.routineId))]
    : saved)].sort((a, b) => a.start - b.start);
  const events = calendar ? (profile?.calendarEvents ?? [])
    .filter(event => event.start >= week.start && event.start < week.end).sort((a, b) => a.start - b.start) : [];
  const distance = history.filter(row => row.startedAt >= week.start && row.startedAt < week.end &&
    (row.source === 'gps' || row.source === 'imported')).reduce((metres, row) => metres + row.metres, 0);
  return <Page title={calendar ? 'Training calendar' : 'Saved plans'}
    subtitle={calendar ? `${dateLabel(days[0])} – ${dateLabel(days[6])} · WIB` : 'Tap a plan to prepare or edit.'}
    back={visitedPlanner ? () => setPlanner(true) : back}>
    <View style={s.segmented} accessibilityRole="tablist">
      {[false, true].map(value => <Pressable key={String(value)} accessibilityRole="tab"
        aria-selected={value === calendar} accessibilityState={{ selected: value === calendar }} onPress={() => setCalendar(value)}
        style={[s.segment, value === calendar && s.segmentActive]}>
        <Text style={styles.buttonText}>{value ? 'Calendar' : `Saved (${saved.length})`}</Text>
      </Pressable>)}
    </View>
    {calendar && <View style={[s.card, s.week]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous week" style={styles.icon}
        onPress={() => setDay(localDay(week.start - 7 * dayMs))}><ChevronLeft size={18} color={colors.ink} /></Pressable>
      <View style={s.weekCopy}>
        <Text style={s.weekDistance}>{`${(distance / 1000).toFixed(2)} km`}</Text>
        <Label muted small>Weekly recorded distance</Label>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Next week" style={styles.icon}
        onPress={() => setDay(localDay(week.end))}><ChevronRight size={18} color={colors.ink} /></Pressable>
    </View>}
    {!rows.length && !events.length && <Note>{calendar ? 'No plans this week.' : 'No saved plans yet.'}</Note>}
    {rows.map(row => <Row key={row.id} title={row.title ?? row.sport ?? row.activity}
      subtitle={`${localDay(row.start)} · ${clockRange(row.start, row.end)} WIB · ${row.area ?? seed.area}${recorded(row) ? ' · Recorded' : ''}`}
      onPress={() => setDetail(row)} />)}
    {events.map(event => <View key={`event:${event.id}`} style={s.card}>
      <Row title={event.title} subtitle={`LocalLoop · ${localDay(event.start)} · ${clockRange(event.start, event.end)} WIB`}
        onPress={() => openEvent(event.id)} />
      <Label muted small>Saved schedule. Check LocalLoop for updates.</Label>
      <Button secondary onPress={() => removeEvent(event.id)}>Remove event from calendar</Button>
    </View>)}
    <Row title="Manage recurring routines" onPress={routines} />
    <Button onPress={() => {
      const date = selectedDay < localDay() ? localDay() : selectedDay;
      changeConfig({ date }); setPlannerAnchor(date);
      setVisitedPlanner(true); setPlanner(true);
    }}>Plan another activity</Button>
    {!!notice && <Text accessibilityRole="alert" style={s.error}>{notice}</Text>}
  </Page>;
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.canvas, borderRadius: 16, borderColor: colors.line, borderWidth: 1, padding: 12, gap: 8 },
  hero: { padding: 16, borderRadius: 22, gap: 8 },
  weatherHeadline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  kicker: { color: colors.muted, fontSize: 11, letterSpacing: 0.7, fontFamily: 'Inter_800ExtraBold' },
  score: { color: colors.ink, fontSize: 38, letterSpacing: -1.2, fontFamily: 'Inter_900Black', fontVariant: ['tabular-nums'] },
  scoreLine: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 4 },
  scoreDenom: { color: colors.muted, fontFamily: 'Inter_700Bold', fontSize: 15 },
  scoreBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 20 },
  best: { backgroundColor: '#EAF4EC', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, gap: 1 },
  formulaToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44,
    gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  formula: { backgroundColor: colors.surface, borderRadius: 12, padding: 12, gap: 8 },
  dateTile: { minWidth: 44, minHeight: 64, borderRadius: 16, gap: 2, backgroundColor: colors.surface,
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 },
  dateSelected: { backgroundColor: colors.ink },
  dateLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: colors.muted },
  dateNumber: { fontFamily: 'Inter_800ExtraBold', fontSize: 16, color: colors.ink },
  dateLight: { color: colors.canvas },
  dateDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.line },
  chips: { flexDirection: 'row', gap: 7 },
  compactChips: { gap: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: { flexGrow: 1, flexBasis: '46%' },
  metricTab: { flexGrow: 1, minWidth: '21%', minHeight: 44, paddingHorizontal: 7, paddingVertical: 6, borderRadius: 22,
    justifyContent: 'center', alignItems: 'center', backgroundColor: colors.surface },
  metricHeading: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 6 },
  metricIcon: { height: 26, width: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  metricNumber: { color: colors.ink, fontSize: 18, fontFamily: 'Inter_800ExtraBold', fontVariant: ['tabular-nums'] },
  barColumn: { width: 44, minHeight: 108, justifyContent: 'flex-end', alignItems: 'center', gap: 4 },
  barTrack: { width: '100%', height: 80, backgroundColor: colors.surface, borderRadius: 6, justifyContent: 'flex-end', overflow: 'hidden' },
  bar: { width: '100%', borderRadius: 6 },
  segmented: { flexDirection: 'row', gap: 4, borderRadius: 24, padding: 4, backgroundColor: colors.surface },
  segment: { flex: 1, minHeight: 44, paddingHorizontal: 6, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: colors.canvas },
  week: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  weekCopy: { flex: 1, alignItems: 'center', gap: 3 },
  weekDistance: { color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontSize: 18 },
  error: { color: colors.danger },
});

const hairline = 'rgba(17,17,17,0.06)';
const plannerShadow = Platform.select({
  ios: { shadowColor: colors.ink, shadowOpacity: 0.04, shadowOffset: { width: 0, height: 1 }, shadowRadius: 6 },
  android: { elevation: 1 },
  default: { boxShadow: '0 1px 2px rgba(17,17,17,0.04), 0 4px 12px rgba(17,17,17,0.03)' },
});
const p = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { paddingHorizontal: 16, paddingBottom: 11, gap: 11 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.canvas, borderWidth: 1, borderColor: hairline,
    alignItems: 'center', justifyContent: 'center', ...plannerShadow },
  title: { flex: 1, color: colors.ink, fontSize: 22, fontFamily: 'Inter_800ExtraBold', letterSpacing: -0.45 },
  savedPill: { minHeight: 44, borderRadius: 22, backgroundColor: colors.canvas, borderWidth: 1, borderColor: hairline, paddingHorizontal: 13,
    flexDirection: 'row', alignItems: 'center', gap: 6, ...plannerShadow },
  dateOuter: { marginHorizontal: -16 },
  dateInner: { paddingHorizontal: 16, paddingVertical: 4, gap: 8 },
  dateCompact: { gap: 4 },
  date: { minWidth: 52, minHeight: 70, borderRadius: 16, backgroundColor: colors.canvas, paddingHorizontal: 5, paddingVertical: 10,
    borderWidth: 1, borderColor: hairline, alignItems: 'center', justifyContent: 'center', gap: 4, ...plannerShadow },
  dateNarrow: { minWidth: 44 },
  dateSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
  dateLight: { color: colors.canvas },
  day: { color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontSize: 15, fontVariant: ['tabular-nums'] },
  dateDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.line },
  dateDotSelected: { backgroundColor: colors.yellow },
  configCard: { borderRadius: 22, backgroundColor: colors.canvas, borderWidth: 1, borderColor: hairline, padding: 15, gap: 12, ...plannerShadow },
  configTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  activityCell: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center', gap: 4 },
  activityValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  flex: { flex: 1, minWidth: 0 },
  configLabel: { color: colors.muted, fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  configValue: { color: colors.ink, fontFamily: 'Inter_700Bold', fontSize: 14 },
  configVertical: { width: 1, height: 34, backgroundColor: colors.line },
  durationCell: { gap: 4 },
  durationRow: { flexDirection: 'row', gap: 4 },
  durationHit: { minWidth: 44, minHeight: 36, justifyContent: 'center', alignItems: 'center' },
  durationPill: { borderRadius: 16, overflow: 'hidden', color: colors.muted, backgroundColor: colors.surface,
    paddingHorizontal: 10, paddingVertical: 8, textAlign: 'center', fontFamily: 'Inter_700Bold', fontSize: 12 },
  durationCompact: { paddingHorizontal: 8 },
  durationSelected: { backgroundColor: colors.ink, color: colors.canvas },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  areaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  change: { borderRadius: 16, overflow: 'hidden', backgroundColor: colors.surface,
    paddingHorizontal: 12, paddingVertical: 8, color: colors.ink, fontFamily: 'Inter_700Bold', fontSize: 12 },
  chooseHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 2, marginTop: 2 },
  chooseTitle: { color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontSize: 17, letterSpacing: -0.3 },
  slots: { gap: 10 },
  slot: { borderRadius: 20, borderWidth: 1.5, borderColor: hairline, backgroundColor: colors.canvas, paddingVertical: 13, paddingHorizontal: 15,
    flexDirection: 'row', alignItems: 'center', gap: 12, ...plannerShadow },
  slotSelected: { borderColor: colors.ink },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.controlBorder, alignItems: 'center', justifyContent: 'center' },
  radioChecked: { backgroundColor: colors.ink, borderColor: colors.ink },
  slotCopy: { flex: 1, minWidth: 0, gap: 3 },
  recommended: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 20, overflow: 'hidden',
    color: colors.amber, backgroundColor: colors.selected, fontFamily: 'Inter_800ExtraBold', fontSize: 10 },
  slotTime: { color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontSize: 18, letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  slotReason: { color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  slotRight: { alignItems: 'flex-end', gap: 5, minWidth: 68 },
  slotScore: { color: colors.ink, fontFamily: 'Inter_900Black', fontSize: 22, letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  denominator: { color: colors.muted, fontFamily: 'Inter_700Bold', fontSize: 11, letterSpacing: 0 },
  level: { borderRadius: 16, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2, fontFamily: 'Inter_700Bold', fontSize: 11 },
  extra: { borderRadius: 20, backgroundColor: colors.canvas, borderWidth: 1, borderColor: hairline, paddingHorizontal: 15, ...plannerShadow },
  extraRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10 },
  breakdown: { backgroundColor: colors.surface, borderRadius: 12, padding: 12, marginBottom: 12, gap: 8 },
  breakdownRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6 },
  footer: { backgroundColor: colors.translucent, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
    paddingHorizontal: 16, paddingTop: 10, gap: 8 },
  safety: { textAlign: 'center', color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 11 },
  save: { minHeight: 52, borderRadius: 26, borderWidth: 1, borderColor: hairline, backgroundColor: colors.yellow,
    paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  saveText: { color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontSize: 15 },
});
