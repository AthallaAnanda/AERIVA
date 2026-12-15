import { StyleSheet, Text, View } from 'react-native';
import { forecastDay } from '../ApiService';
import { useLiveForecast } from '../design/liveForecast';
import { localClock } from '../domain';
import { colors } from './PivotUI';
import { nextRecordingHours, performanceLabel, recordingSplitTimes } from './recordingModel';
import type { Draft } from './recordingModel';

const tint = (aq: number) => aq < 51 ? colors.good : aq < 101 ? colors.amber : aq < 151 ? '#D96616' : colors.danger;
const read = (value: number | null, unit: string) => value == null ? '—' : `${Math.round(value)}${unit}`;

export function RecordingAir({ draft, token }: { draft: Draft; token?: string }) {
  const start = draft.forecast;
  const cached = draft.outlook;
  const area = cached?.area ?? start?.area;
  // The refresh uses only a public forecast point selected before recording, never the current trace.
  const forecast = useLiveForecast(cached?.publicPoint ? token : undefined, area ?? '', forecastDay(0), cached?.publicPoint);
  const outlook = forecast.data ? { area: area ?? '', generatedAt: forecast.data.generatedAt,
    hours: forecast.data.periods.map(({ start, values }) => ({ at: start, aq: values.air, heat: values.heat, rain: values.rainChance })) } : cached;
  const hours = nextRecordingHours(outlook, Date.now());
  return <>
    <View style={s.block}>
      <View style={s.header}><Text accessibilityRole="header" style={s.title}>Session air trend</Text><Text style={s.meta}>Not measured live</Text></View>
      {start?.aq != null && <View style={s.start}><View style={[s.dot, { backgroundColor: tint(start.aq) }]} />
        <Text style={s.value}>{`${start.aq} US AQI`}</Text>
        <Text style={s.meta}>{`Start-area forecast · ${localClock(Date.parse(start.forHour))} WIB`}</Text>
      </View>}
      <Text style={s.meta}>A route-air estimate can be checked after saving if the GPS trace has enough coverage.</Text>
    </View>
    <View style={s.rule} />
    <View style={s.block}>
      <View style={s.header}><Text accessibilityRole="header" style={s.title}>Next hours{area ? ` · ${area}` : ''}</Text>
        <Text style={s.meta}>US AQI · Feels like · Rain chance</Text></View>
      {!hours.length ? <Text accessibilityLiveRegion="polite" style={s.meta}>
        {forecast.loading ? 'Checking the forecast…' : 'No upcoming forecast is available for this recording.'}
      </Text> :
        <>
          <View style={s.list}>{hours.map(hour => <View key={hour.at} style={s.row}
            accessible accessibilityLabel={`${localClock(Date.parse(hour.at))} WIB. US AQI ${read(hour.aq, '')}. Feels like ${read(hour.heat, '°C')}. Rain chance ${read(hour.rain, '%')}.`}>
            <Text style={s.time}>{localClock(Date.parse(hour.at))}</Text>
            <View style={s.forecastTrack} aria-hidden>{hour.aq != null && <View style={[s.fill, {
              width: `${Math.min(100, Math.max(2, hour.aq / 150 * 100))}%`, backgroundColor: tint(hour.aq),
            }]} />}</View>
            <Text style={s.aq}>{read(hour.aq, '')}</Text>
            <Text style={s.weather}>{`${read(hour.heat, '°C')} · ${read(hour.rain, '%')}`}</Text>
          </View>)}</View>
          <Text style={[s.meta, s.callout]}>{outlook?.generatedAt
            ? `Start-area forecast from ${localClock(Date.parse(outlook.generatedAt))} WIB. It does not follow your route.`
            : 'Start-area forecast. It does not follow your route.'}</Text>
        </>}
    </View>
  </>;
}

export function RecordingSplits({ draft }: { draft: Draft }) {
  const times = recordingSplitTimes(draft.splits);
  const valid = times.filter(ms => ms >= 1000);
  const fastest = Math.min(...valid), slowest = Math.max(...valid);
  const cycling = draft.sport === 'Cycling';
  return <View style={s.block}>
    <View style={s.row}>
      <Text style={[s.column, s.time]}>KM</Text>
      <Text style={[s.column, s.expand]}>{cycling ? 'SPEED (KM/H)' : 'PACE (/KM)'}</Text>
      <Text style={[s.column, s.splitAq]}>AQI</Text>
    </View>
    {!times.length ? <Text style={s.meta}>No full kilometre split recorded.</Text> : <>
      <View style={s.list}>{times.map((ms, index) => {
        const label = performanceLabel(draft.sport, 1000, ms).split(' ')[0];
        const best = valid.length > 1 && ms === fastest;
        const width = 100 - (ms - fastest) / Math.max(1, slowest - fastest) * 45;
        return <View key={draft.splits[index].metres} style={s.row}>
          <Text style={s.time}>{`KM ${index + 1}`}</Text>
          <Text style={s.splitValue}>{label}</Text>
          <View style={s.splitTrack} aria-hidden>{label !== '—' && <View style={[s.fill, {
            width: `${width}%`, backgroundColor: best ? colors.yellow : colors.ink,
          }]} />}</View>
          <Text style={s.splitAq}>—</Text>
        </View>;
      })}</View>
      {valid.length > 1 && <View style={s.start}><View style={s.legend} /><Text style={s.meta}>Fastest kilometer split</Text></View>}
      <Text style={s.meta}>Split AQI is not measured during recording.</Text>
    </>}
  </View>;
}

const s = StyleSheet.create({
  block: { gap: 12, paddingVertical: 4 },
  header: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: 8, rowGap: 4 },
  title: { flexShrink: 1, color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontSize: 15, letterSpacing: -0.2 },
  meta: { color: colors.muted, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 17 },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  start: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  dot: { height: 7, width: 7, borderRadius: 4 },
  value: { color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 24, gap: 10 },
  list: { gap: 10 },
  time: { minWidth: 42, color: colors.ink, fontSize: 13, fontFamily: 'Inter_700Bold', fontVariant: ['tabular-nums'] },
  aq: { minWidth: 26, textAlign: 'right', color: colors.ink, fontSize: 13, fontFamily: 'Inter_800ExtraBold' },
  weather: { minWidth: 72, textAlign: 'right', fontVariant: ['tabular-nums'], color: colors.muted, fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  forecastTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.surface },
  fill: { height: '100%', borderRadius: 5 },
  callout: { borderLeftWidth: 2, borderLeftColor: colors.line, paddingLeft: 10, marginTop: 4 },
  expand: { flex: 1 },
  column: { fontSize: 10, color: colors.muted, fontFamily: 'Inter_700Bold', letterSpacing: 0.8 },
  splitValue: { minWidth: 42, fontSize: 14, color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontVariant: ['tabular-nums'] },
  splitTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.surface },
  splitAq: { minWidth: 32, color: colors.muted, textAlign: 'right' },
  legend: { height: 7, width: 17, borderRadius: 4, backgroundColor: colors.yellow },
});
