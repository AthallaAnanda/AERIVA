import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Activity, Bike, ChevronRight, Flag, Footprints, Lock, Map, Mountain, Pause, Play, SlidersHorizontal, Square, Wind, X } from 'lucide-react-native';
import { localClock, localDay } from '../domain';
import { Button, colors, Label, Page, Row, styles } from './PivotUI';
import { canTrackSport, displayTime, noSignalMs, performanceLabel } from './recordingModel';
import type { Draft, ForecastSnapshot, Intervals, Point, SavedActivity, Sport } from './recordingModel';
import { newActivityId } from './recorder';
import type { Recorder } from './useRecorder';
import { RouteMap } from './RouteMap';
import { ActivityAirPanel, RouteStatus, SnapshotReadings, useLocalRoute } from './RouteScreens';
import type { Coordinate } from './routeGeometry';
import { hasRouteLine } from './routeGeometry';
import type { summarizeRouteAir } from './routeAir';
import { ActivityFilesPanel, IntervalReadout } from './TrainingScreens';
import { HeartSensor } from './HeartSensor';
import { StravaShoeIcon } from './StravaIcons';

export function RecorderStatus({ recorder }: { recorder: Recorder }) {
  if (recorder.error) return <Text accessibilityRole="alert" style={s.alert}>{recorder.error}</Text>;
  if (recorder.notice) return <Text accessibilityLiveRegion="polite" style={s.note}>{recorder.notice}</Text>;
  return null;
}

const prepSports = [
  ['Road running', 'Road', StravaShoeIcon], ['Trail running', 'Trail', Mountain], ['Cycling', 'Cycle', Bike], ['Brisk walking', 'Walk', Footprints],
] as const;

export function RecordPrep({ recorder, sport, selectSport, choose, back, open, manual, planId, area, centre, publicArea, routeId, forecast, intervals }: {
  recorder: Recorder; sport: Sport; choose: () => void; back: () => void; open: () => void; manual: () => void; planId?: string;
  area: string; centre?: Coordinate; publicArea?: boolean; routeId?: string; forecast?: ForecastSnapshot; intervals?: Intervals;
  selectSport: (sport: Sport) => void;
}) {
  const insets = useSafeAreaInsets();
  const [autoPause, setAutoPause] = useState(false);
  const [gpsOptions, setGpsOptions] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(250);
  const planned = useLocalRoute(recorder, routeId);
  const start = async (gps: boolean) => {
    if (await recorder.start(gps ? 'gps' : 'duration', sport, autoPause, planId, planned.route?.id, forecast, intervals)) open();
  };
  return <View style={s.prep}>
    <RouteMap fill centre={centre} planned={planned.route?.points} offline={planned.map}
      publicArea={Boolean(publicArea && !routeId && centre)} controlsBottom={sheetHeight + 14} />
    <View style={[s.prepHeader, { top: Math.max(insets.top, 16) + 8 }]} pointerEvents="box-none">
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={back} style={s.circle}>
        <X size={20} color={colors.ink} /></Pressable>
      <View style={s.prepArea}><Text accessibilityRole="header" style={s.prepHeading}>Prepare to record</Text>
        <Text style={s.prepMeta} numberOfLines={1}>{area}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="GPS options" onPress={() => setGpsOptions(true)} style={s.circle}>
        <SlidersHorizontal size={18} color={colors.ink} /></Pressable>
    </View>
    <View style={[s.prepAir, { bottom: sheetHeight + 14 }]} pointerEvents="none">
      <Text style={s.prepScore}>{forecast?.aq == null ? 'AQI N/A' : `${forecast.aq} AQI`}</Text>
      <View style={{ flexShrink: 1 }}><Text style={s.prepHeading}>Area forecast</Text>
        <Text style={s.prepMeta}>{forecast?.heat == null ? '—' : `${forecast.heat}°C`}{forecast?.uv == null ? '' : ` · UV ${forecast.uv}`}</Text></View>
    </View>
    <View style={s.prepSheet} onLayout={event => setSheetHeight(event.nativeEvent.layout.height)}>
      <ScrollView bounces={false} contentContainerStyle={[s.prepContent, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
        <View style={s.handle} />
        <View accessibilityRole="radiogroup" accessibilityLabel="Choose activity type" style={s.sportGrid}>
          {prepSports.map(([value, label, Icon]) => {
            const selected = sport === value;
            const tint = selected ? colors.canvas : colors.ink;
            return <Pressable key={value} accessibilityRole="radio" accessibilityLabel={value} aria-checked={selected} accessibilityState={{ checked: selected }}
              onPress={() => selectSport(value)} style={[s.sportTile, selected && { backgroundColor: colors.ink }]}>
              <Icon size={19} color={tint} strokeWidth={2} /><Text style={[s.prepHeading, { color: tint }]}>{label}</Text>
            </Pressable>;
          })}
        </View>
        <View style={s.prepOptions}>
          <View style={{ flex: 1, minWidth: 0 }}><Text numberOfLines={1} style={s.prepHeading}>
            {planned.route?.title ?? (routeId && planned.loading ? 'Opening planned route…' : 'Open route')}</Text></View>
          <View style={s.inline}><Lock size={13} color={colors.muted} /><Text style={s.prepMeta}>Private</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose a sport" onPress={choose} style={s.misc}>
            <Text style={s.prepHeading} numberOfLines={1}>{prepSports.some(([value]) => value === sport) ? 'More sports' : sport}</Text>
          </Pressable>
        </View>
        {intervals && <Label muted small>{`${intervals.repeats} repeats · ${displayTime(intervals.workMs)} work / ${displayTime(intervals.restMs)} rest`}</Label>}
        {routeId && !planned.loading && !planned.route && <Label muted small>Planned route unavailable. You can still record without it.</Label>}
        {recorder.loading || planned.loading ? <ActivityIndicator color={colors.ink} /> : recorder.draft ? <Button onPress={open}>Recover recording</Button>
          : recorder.enabled ? <>
            <Pressable accessibilityRole="button" accessibilityLabel={canTrackSport(sport) ? 'Start GPS recording' : 'Record duration only'}
              accessibilityState={{ disabled: recorder.busy }} disabled={recorder.busy} onPress={() => void start(canTrackSport(sport))} style={s.start}>
              <Play size={19} fill={colors.ink} color={colors.ink} /><Text style={s.startText}>{`Start ${sport.toLowerCase()}`}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setGpsOptions(true)} style={s.gpsLink}>
              <Text style={s.prepMeta}>No GPS signal? Record indoor or manual</Text>
            </Pressable>
          </> : <Label muted>{recorder.unavailableReason === 'account-identity'
            ? 'This login session is not linked to a private journal. Sign out and log in again. If this persists, Core may need an update.'
            : 'Local GPS and duration recording require the AERIVA native development build.'}</Label>}
        <Label muted small>Opening this screen does not start recording.</Label>
        <RecorderStatus recorder={recorder} />
      </ScrollView>
    </View>
    <RecordingPanel title="GPS options" open={gpsOptions} close={() => setGpsOptions(false)}>
      {forecast && <SnapshotReadings forecast={forecast} />}
      {recorder.enabled && <>
        <View style={s.switchRow}><Label>Auto-pause when stationary</Label><Switch value={autoPause} onValueChange={setAutoPause}
          accessibilityLabel="Auto-pause when stationary" /></View>
        <Button secondary onPress={() => void start(false)} disabled={recorder.busy || recorder.loading}>Record duration only</Button>
        <Button secondary onPress={() => { setGpsOptions(false); manual(); }} disabled={recorder.busy}>Log a manual activity</Button>
      </>}
      <RecorderStatus recorder={recorder} />
    </RecordingPanel>
  </View>;
}

function RecordingPanel({ title, open, close, children }: { title: string; open: boolean; close: () => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return <Modal visible={open} transparent onRequestClose={close}>
    <View style={s.scrim}>
      <View style={s.panelSheet}><View style={s.handle} /><View style={s.panelHeader}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close details" onPress={close} style={s.circle}><X size={17} color={colors.ink} /></Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: Math.max(insets.bottom, 16) }}>{children}</ScrollView></View>
    </View>
  </Modal>;
}

export function RecordingScreen({ recorder, back, saved }: { recorder: Recorder; back: () => void; saved: (id: string) => void }) {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [panel, setPanel] = useState<'splits' | 'air' | 'controls'>();
  const [discard, setDiscard] = useState(false);
  const [sensor, showSensor] = useState(false);
  const [map, showMap] = useState(false);
  const draft = recorder.draft;
  const storedRoute = useLocalRoute(recorder, draft?.routeId);
  const planned = storedRoute.route;
  const capturing = draft?.phase === 'running' || draft?.phase === 'paused';
  usePreventRemove(Boolean(capturing), () => setPanel(undefined));
  if (!draft) return <Page title="Recording" back={back}><RecorderStatus recorder={recorder} /><Label muted>No recording draft found.</Label></Page>;
  const stats = <Stats data={draft} />;
  if (discard) return <Page title="Discard this recording?" back={() => setDiscard(false)}>
    <Label muted>The draft and its GPS trace will be removed. Saved activities are not affected.</Label>
    <Button secondary onPress={() => setDiscard(false)}>Keep recording</Button>
    <Button danger disabled={recorder.busy} onPress={() => void recorder.discard().then(result => { if (result) back(); })}>Discard recording</Button>
    <RecorderStatus recorder={recorder} />
  </Page>;
  if (draft.phase === 'review') return <Page title="Save privately" subtitle={`${localDay(draft.startedAt)} · ${draft.sport}`} back={back}>
    <TextInput style={s.editorialTitle} accessibilityLabel="Activity title" value={title} onChangeText={setTitle}
      placeholder={draft.sport} placeholderTextColor={colors.muted} maxLength={100} />
    <View style={s.inline}><Lock size={13} color={colors.muted} /><Label muted small>Private · On this device</Label></View>
    {(recorder.trace.length > 0 || planned) && <View style={s.reviewMap}>
      <RouteMap fill controlsBottom={8} points={recorder.trace} planned={planned?.points} offline={storedRoute.map} />
    </View>}
    <PerformanceHero data={draft} />
    {draft.forecast && <SnapshotReadings forecast={draft.forecast} />}
    <Label muted>Only you can see this activity. It stays on this device.</Label>
    <Button disabled={recorder.busy} onPress={() => void recorder.save(title.trim() || draft.sport).then(row => { if (row) saved(row.id); })}>
      {recorder.error ? 'Retry save' : 'Save privately'}
    </Button>
    <Button danger disabled={recorder.busy} onPress={() => setDiscard(true)}>Discard draft…</Button>
    <RecorderStatus recorder={recorder} />
  </Page>;
  if (draft.phase === 'interrupted') return <Page title="Recover recording" subtitle={draft.sport} back={back}>
    <RouteMap points={recorder.trace} planned={planned?.points} offline={storedRoute.map} />{stats}<Label muted>Only the saved part of your recording is included.</Label>
    <Button disabled={recorder.busy} onPress={() => void recorder.command('resume')}>Resume draft</Button>
    {draft.mode === 'gps' && <Button secondary disabled={recorder.busy} onPress={() => void recorder.command('duration')}>Switch draft to duration only</Button>}
    <Button secondary disabled={recorder.busy} onPress={() => void recorder.command('finish')}>Review and save draft</Button>
    <Button danger disabled={recorder.busy} onPress={() => setDiscard(true)}>Discard draft…</Button>
    <RecorderStatus recorder={recorder} />
  </Page>;
  const paused = draft.phase === 'paused';
  const gpsLost = !paused && draft.mode === 'gps' && Date.now() - (draft.lastSignalAt ?? draft.gpsFrom) > noSignalMs;
  const mapVisible = map && draft.mode === 'gps';
  const pace = performanceLabel(draft.sport, draft.metres, draft.movingMs);
  const time = displayTime(draft.activeMs);
  const distance = draft.metres ? (draft.metres / 1000).toFixed(2) : draft.lastSignalAt ? '0.00' : '—';
  const tiles = [[pace, /cycling/i.test(draft.sport) ? 'Speed' : 'Pace'], [time, 'Time'], [String(draft.laps.length), 'Lap']];
  return <View style={s.active}>
    <StatusBar style="dark" />
    <ScrollView contentContainerStyle={[s.activeContent, { paddingTop: Math.max(insets.top, 16) + 14,
      paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
      <View style={s.activeHeader}><Label small>{draft.sport} · {draft.mode === 'duration' ? 'Duration only' : gpsLost ? 'GPS signal unavailable'
        : draft.lastSignalAt ? 'GPS active' : 'Waiting for GPS'}</Label>
        <Pressable accessibilityRole="button" accessibilityLabel="Recording options" onPress={() => setPanel('controls')} style={s.circle}>
          <SlidersHorizontal size={17} color={colors.ink} /></Pressable></View>
      <View style={s.telemetry}>{tiles.map(([value, label]) => <View key={label} style={s.telemetryCell}>
        <Text style={s.telemetryValue}>{value}</Text><Text style={s.prepMeta}>{label}</Text></View>)}</View>
      {mapVisible ? <View style={s.liveMap}>
        <RouteMap fill controlsBottom={14} onMapOnly recording points={recorder.trace} planned={planned?.points} offline={storedRoute.map} />
      </View> : <View style={s.hero}>
        <Text style={[s.heroValue, paused && { opacity: 0.65 }]} adjustsFontSizeToFit numberOfLines={1}>
          {draft.mode === 'duration' ? time : distance}</Text>
        <Text style={s.heroCaption}>{draft.mode === 'duration' ? 'Elapsed time' : 'Kilometers'}</Text>
      </View>}
      <Text accessibilityRole="header" style={s.paused}>{paused ? 'PAUSED' : 'RECORDING'}</Text>
      {draft.intervals && <IntervalReadout intervals={draft.intervals} activeMs={draft.activeMs} paused={paused} />}
      {draft.autoPaused && !gpsLost && !paused && <Label muted small>Auto-pause · Waiting for movement</Label>}
      {planned && <RouteStatus planned={planned} position={recorder.trace.at(-1)} gps={draft.mode === 'gps'} paused={paused} />}
      <Pressable accessibilityRole="button" accessibilityLabel="Air & Forecast" onPress={() => setPanel('air')} style={s.airCard}>
        <View style={s.activeHeader}><View style={s.inline}><Wind size={16} color={colors.ink} /><Text style={s.prepHeading}>Start-area forecast</Text></View>
          <ChevronRight size={16} color={colors.muted} /></View>
        <View style={s.aqiScale}>{['#34C759', '#F5B800', '#FF8A00', '#EF4444'].map(tint => <View key={tint} style={{ flex: 1, backgroundColor: tint }} />)}</View>
        <View style={s.telemetry}>
          {[[draft.forecast?.pm25 == null ? '—' : `${draft.forecast.pm25} µg/m³`, 'PM2.5'],
            [draft.forecast?.aq == null ? '—' : String(draft.forecast.aq), 'US AQI'],
            [draft.forecast?.heat == null ? '—' : `${draft.forecast.heat}°`, 'Conditions']].map(([value, label]) =>
            <View key={label} style={s.telemetryCell}><Text style={s.prepHeading}>{value}</Text><Text style={s.prepMeta}>{label}</Text></View>)}
        </View>
      </Pressable>
      <View style={s.captureControls}>
        <RoundControl label={paused ? 'Finish' : 'Lap'} icon={paused ? Square : Flag} disabled={recorder.busy}
          act={() => void recorder.command(paused ? 'finish' : 'lap')} />
        <RoundControl label={paused ? 'Resume' : 'Pause'} icon={paused ? Play : Pause} main disabled={recorder.busy}
          act={() => void recorder.command(paused ? 'resume' : 'pause')} />
        <RoundControl label={mapVisible ? 'Stats' : 'Map'} icon={mapVisible ? Activity : Map}
          disabled={draft.mode !== 'gps'} act={() => showMap(value => !value)} />
      </View>
      {gpsLost && <Button secondary disabled={recorder.busy} onPress={() => void recorder.command('duration')}>Continue without GPS</Button>}
      <RecorderStatus recorder={recorder} />
    </ScrollView>
    <RecordingPanel title={panel === 'controls' ? 'Recording options' : 'Recording details'} open={!!panel}
      close={() => { setPanel(undefined); showSensor(false); }}>
      {panel === 'controls' ? <>
        <Button secondary onPress={() => showSensor(!sensor)}>{sensor ? 'Close heart-rate sensor' : 'Heart-rate sensor'}</Button>
        {sensor && <HeartSensor recording={!paused} record={(at, bpm) => recorder.recordHeartRate(draft.id, at, bpm)} />}
        <Button secondary disabled={recorder.busy} onPress={() => { setPanel(undefined); showSensor(false); void recorder.command('finish'); }}>Finish</Button>
        <Button secondary disabled={recorder.busy} onPress={() => { setPanel(undefined); showSensor(false); void recorder.command('keep'); }}>Keep draft and stop recording</Button>
      </> : <>
        <View style={s.insightButtons}>
          <Button secondary={panel !== 'air'} onPress={() => setPanel('air')}>Air & Forecast</Button>
          <Button secondary={panel !== 'splits'} onPress={() => setPanel('splits')}>Splits</Button>
        </View>
        {panel === 'air' ? <><SnapshotReadings forecast={draft.forecast} />
          <Label muted small>Route-air estimates are available after saving if enough model data covers the route.</Label>
        </> : <Splits splits={draft.splits} sport={draft.sport} />}
      </>}
    </RecordingPanel>
  </View>;
}

function RoundControl({ label, icon: Icon, act, main, disabled }: {
  label: string; icon: typeof Play; act: () => void; main?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} onPress={act}
    disabled={disabled} style={[s.roundWrap, disabled && { opacity: 0.45 }]}>
    <View style={[s.round, main && s.roundMain]}><Icon size={main ? 28 : 20} color={colors.ink} fill={main ? colors.ink : 'none'} /></View>
    <Text style={s.prepMeta}>{label}</Text>
  </Pressable>;
}

type Metrics = Pick<SavedActivity, 'elapsedMs' | 'activeMs' | 'movingMs' | 'metres' | 'sport' | 'laps'> & { source?: SavedActivity['source'] };
function PerformanceHero({ data }: { data: Metrics }) {
  return <View style={s.performance}>
    <View style={s.hero}><Text style={s.reviewValue}>{data.metres > 0 ? (data.metres / 1000).toFixed(2) : '—'}</Text>
      <Text style={s.heroCaption}>Kilometers</Text></View>
    <View style={s.telemetry}>
      {[[performanceLabel(data.sport, data.metres, data.movingMs), /cycling/i.test(data.sport) ? 'Avg speed' : 'Avg pace'],
        [displayTime(data.activeMs), data.source === 'imported' ? 'Covered time' : 'Active time'],
        [String(data.laps.length), 'Laps']].map(([value, label]) => <View key={label} style={s.telemetryCell}>
        <Text style={s.telemetryValue}>{value}</Text><Text style={s.prepMeta}>{label}</Text>
      </View>)}
    </View>
    <Label muted small>{`Elapsed ${displayTime(data.elapsedMs)}${data.metres > 0 ? ` · Moving ${displayTime(data.movingMs)}` : ''}`}</Label>
  </View>;
}

function Stats({ data, dark }: { data: Metrics; dark?: boolean }) {
  const rows = [['Elapsed', displayTime(data.elapsedMs)], [data.source === 'imported' ? 'Covered time' : 'Active', displayTime(data.activeMs)],
    ['Moving', data.metres > 0 ? displayTime(data.movingMs) : '—'],
    ['Distance', data.metres > 0 ? `${(data.metres / 1000).toFixed(2)} km` : '—'],
    [data.sport === 'Cycling' ? 'Avg speed' : 'Avg pace', performanceLabel(data.sport, data.metres, data.movingMs)],
    ['Laps', String(data.laps.length)]];
  return <View style={[s.stats, dark && s.darkPanel]}>{rows.map(([label, value]) => <View key={label} style={s.stat}>
    <Text style={[s.metric, dark && { color: colors.canvas }]}>{value}</Text><Label light={dark} muted={!dark} small>{label}</Label>
  </View>)}</View>;
}

type AirSplits = ReturnType<typeof summarizeRouteAir>['splits'];
function Splits({ splits, light, sport, air }: { splits: Draft['splits']; light?: boolean; sport: string; air?: AirSplits }) {
  if (!splits.length) return <Label light={light} muted={!light}>No full kilometre split recorded.</Label>;
  return <View style={{ gap: 5 }}>{splits.map((split, index) => <Label key={split.metres} light={light}>
    {`KM ${index + 1} · ${performanceLabel(sport, 1000, split.movingMs - (splits[index - 1]?.movingMs ?? 0))}`}
    {air?.[index] && (air[index].aq == null ? ' · Air estimate unavailable' : ` · ${air[index].aq} US AQI estimate`)}</Label>)}</View>;
}

export function SavedScreen({ activity, points, recorder, back, openRoute, token, community }: {
  activity?: SavedActivity; points: Point[]; recorder: Recorder; back: () => void; openRoute: (id: string) => void; token?: string;
  community: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [air, setAir] = useState<ReturnType<typeof summarizeRouteAir>>();
  if (!activity) return <Page title="Activity unavailable" back={back}><Label muted>This activity is not saved on this device.</Label></Page>;
  const routeSaved = recorder.routes.some(route => route.id === activity.id);
  const publication = recorder.publications.some(item => item.id === activity.id);
  return <Page title={activity.title} subtitle={`${activity.sport} · ${localDay(activity.startedAt)} · Private`} back={back}>
    {points.length ? <View style={s.reviewMap}><RouteMap fill controlsBottom={8} points={points} /></View>
      : <Label muted>No GPS trace available.</Label>}<PerformanceHero data={activity} />
    {routeSaved ? <Button secondary onPress={() => openRoute(activity.id)}>Open private route</Button>
      : ['gps', 'imported'].includes(activity.source) && hasRouteLine(points) && <Button secondary disabled={recorder.busy} onPress={() => {
        void recorder.saveRoute(activity.id).then(route => { if (route) openRoute(route.id); });
      }}>Save as private route</Button>}
    {activity.gaps > 0 && <Label muted>{`${activity.gaps} recording interruption(s). Gaps are not counted as distance.`}</Label>}
    {!!activity.area && <Label muted>{activity.area}</Label>}
    {activity.forecast && <SnapshotReadings forecast={activity.forecast} />}
    <ActivityAirPanel activity={activity} hasGps={points.length > 1} token={token} load={recorder.loadAnalysisTrace} report={setAir} />
    <Row title="Splits & performance" /><Splits splits={activity.splits} sport={activity.sport} air={air?.splits} />
    {activity.checkIn && <Row title="Private comfort check-in" subtitle={[activity.checkIn.rating, ...activity.checkIn.tags].join(' · ')} />}
    <ActivityFilesPanel activity={activity} recorder={recorder} hasGps={points.length > 1} />
    {publication ? <Row title="Manage shared card" subtitle="Withdraw the card in Community before deleting the private activity." onPress={community} />
      : confirm ? <>
      <Label muted>This activity and its local trace will be removed. A separately saved route copy will remain until you remove it from Routes.</Label>
      <Button secondary onPress={() => setConfirm(false)}>Keep activity</Button>
      <Button danger disabled={recorder.busy} onPress={() => void recorder.remove(activity.id).then(ok => { if (ok) back(); })}>Delete permanently</Button>
    </> : <Button danger onPress={() => setConfirm(true)}>Delete activity…</Button>}
    <RecorderStatus recorder={recorder} />
  </Page>;
}

export function ManualScreen({ sport, recorder, back, saved }: { sport: Sport; recorder: Recorder; back: () => void; saved: (id: string) => void }) {
  const [id] = useState(newActivityId);
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(localDay);
  const [clock, setClock] = useState(() => localClock(Date.now() - 3600000));
  const [duration, setDuration] = useState('');
  return <Page title="Log a manual activity" subtitle={`${sport} · Private · No GPS trace`} back={back}>
    {([['Activity title', title, setTitle], ['Date (YYYY-MM-DD, WIB)', day, setDay], ['Start time (HH:mm, WIB)', clock, setClock],
      ['Duration in minutes', duration, setDuration]] as const).map(([label, value, change]) => <View key={label} style={{ gap: 5 }}>
      <Label small>{label}</Label><TextInput accessibilityLabel={label} style={s.input} value={value} onChangeText={change} />
    </View>)}
    <Button disabled={recorder.busy} onPress={() => void recorder.manual(id, title, sport, day, clock, duration).then(result => {
      if (result) saved(result.id);
    })}>Save manual activity</Button>
    <RecorderStatus recorder={recorder} />
  </Page>;
}

const s = StyleSheet.create({
  prep: { flex: 1, backgroundColor: '#D6DFCF' },
  prepHeader: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  prepArea: { flex: 1, minWidth: 0, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 22, backgroundColor: colors.translucent, alignItems: 'center' },
  prepHeading: { fontFamily: 'Inter_700Bold', color: colors.ink, fontSize: 13, lineHeight: 18 },
  prepMeta: { fontFamily: 'Inter_600SemiBold', color: colors.muted, fontSize: 11, lineHeight: 16 },
  circle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas },
  prepAir: { position: 'absolute', left: 16, maxWidth: '72%', borderRadius: 18, padding: 8, paddingRight: 12,
    backgroundColor: colors.translucent, flexDirection: 'row', alignItems: 'center', gap: 8 },
  prepScore: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 20, backgroundColor: colors.warm,
    color: colors.amber, fontFamily: 'Inter_800ExtraBold', fontSize: 12 },
  prepSheet: { position: 'absolute', bottom: 0, left: 0, right: 0, maxHeight: '66%', borderTopLeftRadius: 25, borderTopRightRadius: 25,
    backgroundColor: colors.canvas, overflow: 'hidden' },
  prepContent: { paddingTop: 9, paddingHorizontal: 18, gap: 10 },
  handle: { width: 34, height: 4, borderRadius: 2, alignSelf: 'center', backgroundColor: colors.line },
  sportGrid: { flexDirection: 'row', gap: 6 },
  sportTile: { flex: 1, minHeight: 57, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colors.surface },
  prepOptions: { minHeight: 42, paddingHorizontal: 10, borderRadius: 10, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  misc: { minHeight: 44, justifyContent: 'center', maxWidth: '40%' },
  start: { minHeight: 52, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7, borderRadius: 28, backgroundColor: colors.yellow },
  startText: { color: colors.ink, fontSize: 16, fontFamily: 'Inter_800ExtraBold' },
  gpsLink: { minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(17,17,17,0.36)' },
  panelSheet: { backgroundColor: colors.canvas, paddingHorizontal: 20, paddingTop: 10, maxHeight: '82%',
    borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 8 },
  panelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  active: { flex: 1, backgroundColor: colors.canvas },
  activeContent: { paddingHorizontal: 20, gap: 10, flexGrow: 1 },
  activeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  telemetry: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  telemetryCell: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2 },
  telemetryValue: { fontFamily: 'Inter_900Black', color: colors.ink, fontSize: 22, fontVariant: ['tabular-nums'], textAlign: 'center' },
  hero: { flex: 1, minHeight: 154, justifyContent: 'center', alignItems: 'center' },
  heroValue: { fontFamily: 'Inter_900Black', color: colors.ink, fontSize: 96, letterSpacing: -5, fontVariant: ['tabular-nums'], maxWidth: '100%' },
  heroCaption: { color: colors.muted, fontFamily: 'Inter_700Bold', fontSize: 18 },
  editorialTitle: { minHeight: 52, color: colors.ink, fontFamily: 'Inter_900Black', fontSize: 28,
    letterSpacing: -0.65, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  reviewMap: { height: 228, borderRadius: 18, overflow: 'hidden' },
  reviewValue: { color: colors.ink, fontFamily: 'Inter_900Black', fontSize: 66, letterSpacing: -3, fontVariant: ['tabular-nums'] },
  performance: { gap: 12, alignItems: 'stretch' },
  paused: { alignSelf: 'center', color: colors.muted, fontFamily: 'Inter_800ExtraBold', fontSize: 11, letterSpacing: 2 },
  airCard: { borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 12, gap: 9 },
  aqiScale: { flexDirection: 'row', height: 5, borderRadius: 3, overflow: 'hidden' },
  captureControls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 24 },
  roundWrap: { alignItems: 'center', gap: 4, minWidth: 58 },
  round: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  roundMain: { width: 74, height: 74, borderRadius: 37, backgroundColor: colors.yellow },
  liveMap: { minHeight: 190, flex: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: '#D6DFCF' },
  insightButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  darkPanel: { backgroundColor: '#292929' },
  stat: { flexGrow: 1, minWidth: '28%', paddingHorizontal: 6 },
  stats: { padding: 12, gap: 10, borderRadius: 16, backgroundColor: colors.surface, flexDirection: 'row', flexWrap: 'wrap' },
  metric: { color: colors.ink, fontSize: 18, fontVariant: ['tabular-nums'], fontFamily: 'Inter_700Bold' },
  input: { minHeight: 48, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.surface, color: colors.ink, fontSize: 16 },
  switchRow: { minHeight: 48, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  alert: { padding: 10, backgroundColor: '#FDEEEF', color: colors.danger, borderRadius: 12 },
  note: { color: colors.muted },
});
