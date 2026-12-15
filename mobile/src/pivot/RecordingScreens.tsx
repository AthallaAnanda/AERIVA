import { Fragment, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Activity, ArrowLeft, BarChart2, Bike, ChevronDown, ChevronRight, ChevronUp, Flag, Footprints, Heart, Lock, Map, Mountain, Pause, Pencil, Play, Share2, SlidersHorizontal, Square, Wind, X } from 'lucide-react-native';
import { localClock, localDay } from '../domain';
import { LoadingLabel, Button, colors, Field, Label, Note, Page, Row, styles } from './PivotUI';
import { canTrackSport, displayTime, noSignalMs, performanceLabel, recentMovementHeading } from './recordingModel';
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
import { RecordingAir, RecordingSplits } from './RecordingInsights';

const activityDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'Asia/Jakarta' });

export function RecorderStatus({ recorder }: { recorder: Recorder }) {
  if (recorder.error) return <Text accessibilityRole="alert" style={s.alert}>{recorder.error}</Text>;
  if (recorder.notice) return <Text accessibilityLiveRegion="polite" style={s.note}>{recorder.notice}</Text>;
  return null;
}

const prepSports = [
  ['Road running', 'Road', StravaShoeIcon], ['Trail running', 'Trail', Mountain], ['Cycling', 'Cycle', Bike], ['Brisk walking', 'Walk', Footprints],
] as const;

export function RecordPrep({ recorder, sport, selectSport, choose, back, open, manual, planId, area, centre, publicArea, routeId, forecast, outlook, intervals }: {
  recorder: Recorder; sport: Sport; choose: () => void; back: () => void; open: () => void; manual: () => void; planId?: string;
  area: string; centre?: Coordinate; publicArea?: boolean; routeId?: string; forecast?: ForecastSnapshot; outlook?: Draft['outlook']; intervals?: Intervals;
  selectSport: (sport: Sport) => void;
}) {
  const insets = useSafeAreaInsets();
  const [autoPause, setAutoPause] = useState(false);
  const [gpsOptions, setGpsOptions] = useState(false);
  const [triedGps, setTriedGps] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(250);
  const planned = useLocalRoute(recorder, routeId);
  const start = async (gps: boolean) => {
    if (gps) setTriedGps(true);
    if (await recorder.start(gps ? 'gps' : 'duration', sport, autoPause, planId, planned.route?.id, forecast, intervals, outlook)) open();
  };
  if (triedGps && recorder.gpsUnavailable) return <Page title="GPS unavailable"
    subtitle="You can still record duration without a GPS route." back={() => setTriedGps(false)}>
    <RecorderStatus recorder={recorder} />
    <Button disabled={recorder.busy} onPress={() => void start(false)}>Record duration only</Button>
    <Button secondary disabled={recorder.busy} onPress={manual}>Log a manual activity</Button>
  </Page>;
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
        {recorder.loading || planned.loading ? <LoadingLabel>Preparing recorder…</LoadingLabel> : recorder.draft ? <Button onPress={open}>Recover recording</Button>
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

function RecordingPanel({ title, open, close, children }: { title: React.ReactNode; open: boolean; close: () => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return <Modal visible={open} transparent onRequestClose={close}>
    <View style={s.scrim}>
      <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={close} />
      <View style={[s.panelSheet, typeof title !== 'string' && s.insightSheet]} accessibilityViewIsModal>
        <View style={s.handle} /><View style={s.panelHeader}>
        {typeof title === 'string' ? <Text accessibilityRole="header" style={styles.title}>{title}</Text> : title}
        <Pressable accessibilityRole="button" accessibilityLabel="Close details" onPress={close} style={s.circle}><X size={17} color={colors.ink} /></Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: Math.max(insets.bottom, 16) }}>{children}</ScrollView></View>
    </View>
  </Modal>;
}

export function RecordingScreen({ recorder, token, back, saved }: { recorder: Recorder; token?: string; back: () => void; saved: (id: string) => void }) {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const titleInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [panel, setPanel] = useState<'splits' | 'air' | 'controls'>();
  const [discard, setDiscard] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [sensor, showSensor] = useState(false);
  const [map, showMap] = useState(true);
  const [hiddenOnlineMapDraft, setHiddenOnlineMapDraft] = useState<string>();
  const draft = recorder.draft;
  const storedRoute = useLocalRoute(recorder, draft?.routeId);
  const planned = storedRoute.route;
  const capturing = draft?.phase === 'running' || draft?.phase === 'paused';
  usePreventRemove(Boolean(capturing), () => setPanel(undefined));
  if (!draft) return <Page title="Recording" back={back}><RecorderStatus recorder={recorder} /><Label muted>No recording draft found.</Label></Page>;
  const stats = <Stats data={draft} />;
  const saveDraft = () => void recorder.save(title.trim() || draft.sport).then(row => {
    if (row) saved(row.id); else setSaveFailed(true);
  });
  if (discard) return <Page title="Discard this recording?" back={() => setDiscard(false)}
    subtitle="The draft and its GPS trace will be removed. Saved activities are not affected.">
    <Button secondary onPress={() => setDiscard(false)}>Keep recording</Button>
    <Button danger disabled={recorder.busy} onPress={() => void recorder.discard().then(result => { if (result) back(); })}>Discard recording</Button>
    <RecorderStatus recorder={recorder} />
  </Page>;
  if (draft.phase === 'review' && saveFailed) return <Page title="Recording not saved" back={() => setSaveFailed(false)}
    subtitle="Your recording has not been discarded. Retry or keep the draft.">
    <RecorderStatus recorder={recorder} />
    <Button disabled={recorder.busy} onPress={saveDraft}>Retry save</Button>
    <Button secondary disabled={recorder.busy} onPress={back}>Keep draft</Button>
  </Page>;
  const top = Math.max(insets.top, 16) + 8;
  const bottom = Math.max(insets.bottom, 16) + 12;
  if (draft.phase === 'review') return <KeyboardAvoidingView style={s.active} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.activeContent, { paddingTop: top, paddingBottom: bottom }]}>
      <View style={s.activeHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={back} style={styles.icon}><ArrowLeft size={19} color={colors.ink} /></Pressable>
        <Text accessibilityRole="header" style={styles.flowLabel}>Save activity</Text>
        <View style={s.inline}><Lock size={12} color={colors.muted} /><Label muted small>Private</Label></View>
      </View>
      <View style={s.titleEditor}>
        <TextInput ref={titleInput} style={s.editorialTitle} accessibilityLabel="Activity title" value={title} onChangeText={setTitle}
          placeholder={draft.sport} placeholderTextColor={colors.muted} maxLength={100} />
        <Pressable accessibilityRole="button" accessibilityLabel="Edit activity title" onPress={() => titleInput.current?.focus()} style={styles.icon}>
          <Pencil size={14} color={colors.ink} />
        </Pressable>
      </View>
      <Label muted small>{[localDay(draft.startedAt), draft.forecast?.area, draft.sport].filter(Boolean).join(' · ')}</Label>
      {recorder.trace.length > 0 && <View style={s.reviewMap}>
        <RouteMap fill onMapOnly interactivePreview points={recorder.trace} offline={storedRoute.map} />
      </View>}
      <View style={s.reviewStats}><PerformanceHero data={draft} /></View>
      <AirSummary forecast={draft.forecast} />
      <RecorderStatus recorder={recorder} />
      <Button disabled={recorder.busy} onPress={saveDraft}>Save privately</Button>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: recorder.busy }} disabled={recorder.busy}
        onPress={() => setDiscard(true)} style={s.discardLink}><Text style={s.discardText}>Discard</Text></Pressable>
    </ScrollView>
  </KeyboardAvoidingView>;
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
  const paceName = /cycling/i.test(draft.sport) ? 'Speed' : 'Pace';
  const status = draft.mode === 'duration' ? 'Duration only' : gpsLost ? 'GPS signal lost'
    : draft.lastSignalAt ? 'GPS active' : 'Waiting for GPS';
  const tiles = mapVisible ? [[time, 'Time'], [pace, paceName], [distance, 'km']]
    : [[pace, paceName], [time, 'Time'], [String(draft.laps.length), 'Lap']];
  const toggleMap = () => showMap(value => !value);
  const sessionOptions = <Pressable accessibilityRole="button" accessibilityLabel="Recording options" onPress={() => setPanel('controls')} style={styles.icon}>
    <SlidersHorizontal size={17} color={colors.ink} />
  </Pressable>;
  const sessionNotes = <>
    {draft.intervals && <IntervalReadout intervals={draft.intervals} activeMs={draft.activeMs} paused={paused} />}
    {draft.autoPaused && !gpsLost && !paused && <Label muted small>Auto-pause · Waiting for movement</Label>}
    {planned && <RouteStatus planned={planned} position={recorder.trace.at(-1)} gps={draft.mode === 'gps'} paused={paused} />}
    {gpsLost && <Note>Distance stays at the last valid GPS point. Missing sections are not connected.</Note>}
    {gpsLost && <Button secondary disabled={recorder.busy} onPress={() => void recorder.command('duration')}>Continue without GPS</Button>}
    <RecorderStatus recorder={recorder} />
  </>;
  const controls = <View style={s.captureControls}>
    <RoundControl label={paused ? 'Finish' : 'Lap'} icon={paused ? Square : Flag} finish={paused} disabled={recorder.busy}
      act={() => void recorder.command(paused ? 'finish' : 'lap')} />
    <RoundControl label={paused ? 'Resume' : 'Pause'} icon={paused ? Play : Pause} main disabled={recorder.busy}
      act={() => void recorder.command(paused ? 'resume' : 'pause')} />
    <RoundControl label={mapVisible ? 'Stats' : 'Map'} icon={mapVisible ? Activity : Map}
      disabled={draft.mode !== 'gps'} act={toggleMap} />
  </View>;
  return <View style={s.active}>
    <StatusBar style="dark" />
    {mapVisible ? <>
      <View style={s.mapCanvas}>
        <RouteMap fill controlsBottom={30} autoLoadOnlineMap showUserLocation points={recorder.trace} position={recorder.trace.at(-1)}
          movementHeading={paused || gpsLost ? undefined : recentMovementHeading(recorder.trace, Date.now())}
          planned={planned?.points} offline={storedRoute.map}
          onlineMap={{ enabled: hiddenOnlineMapDraft !== draft.id, setEnabled: enabled => setHiddenOnlineMapDraft(enabled ? undefined : draft.id) }} />
        <View pointerEvents="box-none" style={[s.mapHeader, { top }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Air & Forecast" onPress={() => setPanel('air')} style={s.mapAir}>
            <Wind size={15} color={colors.ink} /><Text style={s.prepHeading}>{draft.forecast?.aq == null ? 'Show detail' : `${draft.forecast.aq} US AQI · Show detail`}</Text>
            <ChevronRight size={14} color={colors.muted} />
          </Pressable>
          {sessionOptions}
        </View>
      </View>
      <View style={s.mapDock}>
        <ScrollView bounces={false} style={s.mapDockScroll} contentContainerStyle={[s.mapDockContent, { paddingBottom: bottom }]}>
          <View style={s.stateSlot}>{paused ? <Text accessibilityRole="header" style={s.paused}>PAUSED</Text> : <View style={s.handle} />}</View>
          <Telemetry tiles={tiles} dim={paused} />
          <Text accessibilityLiveRegion="polite" style={s.mapStatus}>{status}</Text>
          {controls}
          {sessionNotes}
        </ScrollView>
      </View>
    </> : <ScrollView contentContainerStyle={[s.activeContent, { paddingTop: top, paddingBottom: bottom }]}>
      <View style={s.activeHeader}>
        <Text accessibilityLiveRegion="polite" style={s.prepMeta}>{draft.sport} · {status}</Text>
        {sessionOptions}
      </View>
      <Telemetry tiles={tiles} dim={paused} />
      <View style={s.hero}>
        <Text style={[s.heroValue, paused && s.dim]} adjustsFontSizeToFit numberOfLines={1}>
          {draft.mode === 'duration' ? time : distance}</Text>
        <Text style={s.heroCaption}>{draft.mode === 'duration' ? 'Active time' : 'Kilometers'}</Text>
        <View style={s.stateSlot}>{paused && <Text accessibilityRole="header" style={s.paused}>PAUSED</Text>}</View>
      </View>
      {sessionNotes}
      <AirSummary forecast={draft.forecast} showDetails={() => setPanel('air')} />
      {controls}
    </ScrollView>}
    <RecordingPanel title={panel === 'controls' ? 'Recording options' : <View style={s.insightButtons} accessibilityRole="tablist">
      {(['air', 'splits'] as const).map(tab => <Pressable key={tab} accessibilityRole="tab" aria-selected={panel === tab}
        accessibilityState={{ selected: panel === tab }} onPress={() => setPanel(tab)} style={[s.insightTab, panel === tab && s.insightSelected]}>
        <Text style={[s.insightLabel, panel === tab && s.insightLabelActive]}>{tab === 'air' ? 'Air & Forecast' : 'Splits'}</Text>
      </Pressable>)}
    </View>} open={!!panel}
      close={() => { setPanel(undefined); showSensor(false); }}>
      {panel === 'controls' ? <>
        <Button secondary onPress={() => showSensor(!sensor)}>{sensor ? 'Close heart-rate sensor' : 'Heart-rate sensor'}</Button>
        {sensor && <HeartSensor recording={!paused} record={(at, bpm) => recorder.recordHeartRate(draft.id, at, bpm)} />}
        <Button secondary disabled={recorder.busy} onPress={() => { setPanel(undefined); showSensor(false); void recorder.command('finish'); }}>Finish</Button>
        <Button secondary disabled={recorder.busy} onPress={() => { setPanel(undefined); showSensor(false); void recorder.command('keep'); }}>Keep draft and stop recording</Button>
       </> : panel === 'air' ? <RecordingAir draft={draft} token={token} />
         : <><Telemetry small tiles={[[pace, `Avg ${paceName.toLowerCase()}`], [distance === '—' ? distance : `${distance} km`, 'Distance'],
           [String(draft.laps.length), 'Laps']]} />
           <View style={s.insightRule} /><RecordingSplits draft={draft} /></>}
    </RecordingPanel>
  </View>;
}

function RoundControl({ label, icon: Icon, act, main, finish, disabled }: {
  label: string; icon: typeof Play; act: () => void; main?: boolean; finish?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} onPress={act}
    disabled={disabled} style={[s.roundWrap, disabled && { opacity: 0.45 }]}>
    <View style={s.roundSlot}><View style={[s.round, main && s.roundMain, finish && s.roundFinish]}>
      <Icon size={main ? 28 : 20} color={finish ? colors.canvas : colors.ink}
        fill={finish ? colors.canvas : main ? colors.ink : 'none'} />
    </View></View>
    <Text style={s.prepMeta}>{label}</Text>
  </Pressable>;
}

function Telemetry({ tiles, dim, small, detail }: { tiles: string[][]; dim?: boolean; small?: boolean; detail?: boolean }) {
  return <View style={[s.telemetry, dim && s.dim]}>{tiles.map(([value, label], index) => <Fragment key={label}>
    {index > 0 && <View aria-hidden style={s.metricDivider} />}
    <View style={s.telemetryCell}>
      <Text style={small ? s.prepHeading : [s.telemetryValue, detail && s.detailMetric]}>{value}</Text><Text style={s.prepMeta}>{label}</Text>
    </View>
  </Fragment>)}</View>;
}

function AirScale({ aq }: { aq: number }) {
  return <View aria-hidden style={s.aqiScaleWrap}>
    <View style={s.aqiScale}>{['#34C759', '#F5B800', '#FF8A00', '#EF4444'].map(tint => <View key={tint} style={[s.aqiBand, { backgroundColor: tint }]} />)}</View>
    <View style={[s.aqiDot, { left: `${Math.max(4, Math.min(96, aq / 200 * 100))}%` }]} />
  </View>;
}

function AirSummary({ forecast, showDetails }: {
  forecast?: ForecastSnapshot; showDetails?: () => void;
}) {
  const aq = forecast?.aq;
  const pm = forecast?.pm25;
  const content = <>
    <View style={s.activeHeader}>
      <View style={s.inline}><Wind size={15} color={colors.ink} /><Text style={s.prepHeading}>Start-area forecast</Text></View>
      {showDetails && <View style={s.inline}><Text style={s.prepMeta}>Show detail</Text><ChevronRight size={14} color={colors.muted} /></View>}
    </View>
    {aq != null && <AirScale aq={aq} />}
    <Telemetry small tiles={[
      [pm == null ? '—' : `${pm} µg/m³`, 'PM2.5'],
      [aq == null ? '—' : String(aq), 'US AQI'],
      [[forecast?.heat == null ? '' : `${forecast.heat}°C`, forecast?.uv == null ? '' : `UV ${forecast.uv}`].filter(Boolean).join(' · ') || '—', 'Conditions'],
    ]} />
  </>;
  return showDetails ? <Pressable accessibilityRole="button" accessibilityLabel="Air & Forecast" onPress={showDetails} style={s.airCard}>{content}</Pressable>
    : <View style={s.airCard}>{content}</View>;
}

type Metrics = Pick<SavedActivity, 'elapsedMs' | 'activeMs' | 'movingMs' | 'metres' | 'sport' | 'laps'> & { source?: SavedActivity['source'] };
function PerformanceHero({ data }: { data: Metrics }) {
  return <View style={s.performance}>
    <View style={s.reviewDistance}><Text style={s.reviewValue}>{data.metres > 0 ? (data.metres / 1000).toFixed(2) : '—'}</Text>
      <Text style={s.heroCaption}>Kilometers</Text></View>
    <Telemetry tiles={[[performanceLabel(data.sport, data.metres, data.movingMs), /cycling/i.test(data.sport) ? 'Avg speed' : 'Avg pace'],
      [displayTime(data.activeMs), data.source === 'imported' ? 'Covered time' : 'Active time'],
      [String(data.laps.length), 'Laps']]} />
    <View style={s.insightRule} />
    <Telemetry small tiles={[
      [displayTime(data.elapsedMs), 'Elapsed time'],
      [data.movingMs > 0 ? displayTime(data.movingMs) : '—', 'Moving time'],
    ]} />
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

export function SavedScreen({ activity, points, recorder, back, openRoute, token, community, checkIn, splits, share }: {
  activity?: SavedActivity; points: Point[]; recorder: Recorder; back: () => void; openRoute: (id: string) => void; token?: string;
  community: () => void; checkIn: () => void; splits: (air?: ReturnType<typeof summarizeRouteAir>) => void; share: (aq?: number) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [options, showOptions] = useState(false);
  const [allowMap, setAllowMap] = useState(false);
  const { map: offlineMap } = useLocalRoute(recorder, activity?.id);
  const insets = useSafeAreaInsets();
  if (!activity) return <Page title="Activity unavailable" back={back}><Label muted>This activity is not saved on this device.</Label></Page>;
  const air = activity.routeAir;
  const aq = air?.aq;
  const cycling = /cycling/i.test(activity.sport);
  const coverage = air ? Math.floor(air.coverage * 100) : 0;
  const routeSaved = recorder.routes.some(route => route.id === activity.id);
  const publication = recorder.publications.some(item => item.id === activity.id);
  return <ScrollView style={s.active} showsVerticalScrollIndicator={false} contentContainerStyle={[s.detailContent,
    { paddingTop: Math.max(insets.top, 16) + 8, paddingBottom: Math.max(insets.bottom, 16) + 36 }]}>
    <View style={s.detailTop}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={back} style={styles.icon}>
        <ArrowLeft size={19} color={colors.ink} />
      </Pressable>
      <View style={s.actionCopy}>
        <Text accessibilityRole="header" accessibilityLabel={activity.title} numberOfLines={1} style={s.detailTitle}>{activity.title}</Text>
        <Text style={s.detailSub}>{`${activityDate.format(activity.startedAt)} · ${activity.sport} · Private`}</Text>
      </View>
    </View>
    {points.length > 0 && <View style={s.detailMap}>
      <RouteMap fill onMapOnly={!allowMap} interactivePreview controlsBottom={6} points={points} offline={offlineMap} />
    </View>}
    <View style={s.detailStats}>
      <View style={s.reviewDistance}>
        <Text style={s.reviewValue}>{activity.metres > 0 ? (activity.metres / 1000).toFixed(2) : '—'}</Text>
        <Text style={s.detailUnit}>Kilometers</Text>
      </View>
      <Telemetry detail tiles={[
        [performanceLabel(activity.sport, activity.metres, activity.movingMs).replace(/ (?:\/km|km\/h)$/, ''),
          cycling ? 'Avg speed (km/h)' : 'Avg pace (/km)'],
        [displayTime(activity.activeMs), activity.source === 'imported' ? 'Covered time' : 'Duration'],
        [aq == null ? '—' : String(aq), 'Avg AQI'],
      ]} />
    </View>
    <View style={s.airCard}>
      <View style={s.detailAirHeader}>
        <View style={s.inline}><Wind size={15} color={colors.ink} /><Text style={s.prepHeading}>Air quality tracking</Text></View>
        {aq != null && <Text style={s.detailSub}>{`${aq} US AQI · Model estimate`}</Text>}
      </View>
      {aq == null ? <Text style={s.detailSub}>{coverage > 0
        ? `Session AQI unavailable. Coverage: ${coverage}%.`
        : 'Session AQI unavailable for this activity.'}</Text> : <>
        <AirScale aq={aq} />
        <Telemetry small tiles={[
          [air?.pm25 == null ? '—' : `${air.pm25} µg/m³`, 'Avg PM2.5'],
          [`${coverage}%`, 'Coverage'],
          [activity.forecast?.heat == null ? '—' : `${activity.forecast.heat}°C`, 'Feels like at start'],
        ]} />
      </>}
    </View>
    <View>
      <DetailAction icon={BarChart2} title={cycling ? 'Splits & speed breakdown' : 'Splits & pace breakdown'}
        subtitle={activity.splits.length ? `Kilometer splits and ${cycling ? 'speed' : 'pace'} trend` : 'No full kilometre split recorded'}
        onPress={() => splits(air)} />
      <DetailAction icon={Heart} title="Breathing & comfort check-in" subtitle={activity.checkIn ? `${activity.checkIn.rating} · Private`
        : 'Log how the air felt during your activity'} onPress={checkIn} />
      <DetailAction icon={Share2} title="Share activity" subtitle="Export a summary card without the GPS route" onPress={() => share(air?.aq ?? undefined)} />
    </View>
    <Pressable accessibilityRole="button" aria-expanded={options} accessibilityState={{ expanded: options }}
      onPress={() => { showOptions(!options); setConfirm(false); }} style={s.detailOptions}>
      <Text style={s.prepHeading}>Activity options</Text>
      {options ? <ChevronUp size={16} color={colors.muted} /> : <ChevronDown size={16} color={colors.muted} />}
    </Pressable>
    {options && <View style={s.optionsBody}>
      <Label muted small>{`Elapsed ${displayTime(activity.elapsedMs)}${activity.movingMs > 0 ? ` · Moving ${displayTime(activity.movingMs)}` : ''}`}</Label>
      {points.length > 0 && <Button secondary onPress={() => setAllowMap(!allowMap)}>
        {allowMap ? 'Hide map controls' : 'Show map controls'}
      </Button>}
      {routeSaved ? <Button secondary onPress={() => openRoute(activity.id)}>Open private route</Button>
        : ['gps', 'imported'].includes(activity.source) && hasRouteLine(points) && <Button secondary disabled={recorder.busy} onPress={() => {
          void recorder.saveRoute(activity.id).then(route => { if (route) openRoute(route.id); });
        }}>Save as private route</Button>}
      {activity.gaps > 0 && <Label muted>{`${activity.gaps} recording interruption(s). Gaps are not counted as distance.`}</Label>}
      {!!activity.area && <Label muted>{activity.area}</Label>}
      {activity.forecast && <SnapshotReadings forecast={activity.forecast} />}
      <ActivityAirPanel activity={activity} hasGps={points.length > 1} token={token} load={recorder.loadAnalysisTrace} save={recorder.saveRouteAir} />
      <ActivityFilesPanel activity={activity} recorder={recorder} hasGps={points.length > 1} />
      {publication ? <Row title="Manage shared card" subtitle="Withdraw the card in Community before deleting the private activity." onPress={community} />
        : confirm ? <>
        <Label muted>This activity and its local trace will be removed. A separately saved route copy will remain until you remove it from Routes.</Label>
        <Button secondary onPress={() => setConfirm(false)}>Keep activity</Button>
        <Button danger disabled={recorder.busy} onPress={() => void recorder.remove(activity.id).then(ok => { if (ok) back(); })}>Delete permanently</Button>
      </> : <Button danger onPress={() => setConfirm(true)}>Delete activity…</Button>}
    </View>}
    <RecorderStatus recorder={recorder} />
  </ScrollView>;
}

function DetailAction({ icon: Icon, title, subtitle, onPress }: {
  icon: typeof Share2; title: string; subtitle: string; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={subtitle} onPress={onPress}
    style={({ pressed }) => [s.detailAction, pressed && styles.pressed]}>
    <View style={s.actionIcon}><Icon size={16} color={colors.ink} /></View>
    <View style={s.actionCopy}><Text style={s.actionTitle}>{title}</Text><Text style={s.detailSub}>{subtitle}</Text></View>
    <ChevronRight size={17} color={colors.muted} />
  </Pressable>;
}

export function ManualScreen({ sport, recorder, back, saved }: { sport: Sport; recorder: Recorder; back: () => void; saved: (id: string) => void }) {
  const [id] = useState(newActivityId);
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(() => localDay(Date.now() - 3600000));
  const [clock, setClock] = useState(() => localClock(Date.now() - 3600000));
  const [duration, setDuration] = useState('');
  const [distance, setDistance] = useState('');
  return <Page title="Log a manual activity" subtitle="Private entry. No GPS trace, splits, or AQI measurement is created." back={back}>
    <Field label="Activity title" value={title} onChangeText={setTitle} placeholder="Evening walk" maxLength={100} />
    <Field label="Duration (minutes)" value={duration} onChangeText={setDuration} placeholder="30" keyboardType="number-pad" />
    <Field label="Distance (km, optional)" value={distance} onChangeText={setDistance} placeholder="4.8" keyboardType="decimal-pad" />
    <Field label="Date (YYYY-MM-DD, WIB)" value={day} onChangeText={setDay} />
    <Field label="Start time (HH:mm, WIB)" value={clock} onChangeText={setClock} />
    <Note>{sport}</Note>
    <Button disabled={recorder.busy} onPress={() => void recorder.manual(id, title, sport, day, clock, duration, distance).then(result => {
      if (result) saved(result.id);
    })}>Save private activity</Button>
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
  insightSheet: { minHeight: '52%', borderTopLeftRadius: 28, borderTopRightRadius: 28, gap: 12 },
  insightRule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  panelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  active: { flex: 1, backgroundColor: colors.canvas },
  activeContent: { paddingHorizontal: 20, gap: 12, flexGrow: 1 },
  activeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  telemetry: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  telemetryCell: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  telemetryValue: { fontFamily: 'Inter_800ExtraBold', color: colors.ink, fontSize: 24, letterSpacing: -0.7,
    fontVariant: ['tabular-nums'], textAlign: 'center' },
  metricDivider: { height: 26, width: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  hero: { flex: 1, minHeight: 160, justifyContent: 'center', alignItems: 'center' },
  heroValue: { fontFamily: 'Inter_900Black', color: colors.ink, fontSize: 92, lineHeight: 100, letterSpacing: -3.5,
    fontVariant: ['tabular-nums'], maxWidth: '100%' },
  heroCaption: { color: colors.muted, fontFamily: 'Inter_700Bold', fontSize: 14, letterSpacing: 1.2, textTransform: 'uppercase' },
  dim: { opacity: 0.58 },
  titleEditor: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  editorialTitle: { flex: 1, minWidth: 0, minHeight: 52, color: colors.ink, fontFamily: 'Inter_900Black', fontSize: 28, letterSpacing: -0.65 },
  reviewMap: { height: 176, borderRadius: 20, overflow: 'hidden' },
  reviewStats: { flexGrow: 1, justifyContent: 'center' },
  reviewDistance: { alignItems: 'center', gap: 2 },
  reviewValue: { color: colors.ink, fontFamily: 'Inter_900Black', fontSize: 58, letterSpacing: -2.2, fontVariant: ['tabular-nums'] },
  performance: { gap: 12, alignItems: 'stretch' },
  stateSlot: { minHeight: 22, justifyContent: 'center', alignItems: 'center' },
  paused: { color: colors.amber, fontFamily: 'Inter_800ExtraBold', fontSize: 12, letterSpacing: 1.8 },
  airCard: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line, paddingTop: 16, paddingBottom: 6, gap: 12 },
  aqiScaleWrap: { height: 14, justifyContent: 'center' },
  aqiScale: { flexDirection: 'row', height: 4, gap: 3 },
  aqiBand: { flex: 1, borderRadius: 2 },
  aqiDot: { position: 'absolute', width: 14, height: 14, borderRadius: 7, marginLeft: -7,
    backgroundColor: colors.canvas, borderWidth: 2, borderColor: colors.ink },
  captureControls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 24 },
  roundWrap: { alignItems: 'center', gap: 4, minWidth: 54 },
  roundSlot: { height: 78, justifyContent: 'center' },
  round: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  roundMain: { width: 78, height: 78, borderRadius: 39, backgroundColor: colors.yellow },
  roundFinish: { backgroundColor: colors.ink },
  mapCanvas: { flex: 1, backgroundColor: '#D6DFCF' },
  mapHeader: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  mapAir: { flexShrink: 1, minHeight: 44, paddingHorizontal: 12, borderRadius: 22, backgroundColor: colors.canvas,
    flexDirection: 'row', alignItems: 'center', gap: 7 },
  mapDock: { maxHeight: '62%', marginTop: -12, backgroundColor: colors.canvas, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line, overflow: 'hidden' },
  mapDockScroll: { flexGrow: 0 },
  mapDockContent: { paddingTop: 10, paddingHorizontal: 20, gap: 8 },
  mapStatus: { textAlign: 'center', color: colors.muted, fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  insightButtons: { flex: 1, flexDirection: 'row', gap: 3, padding: 3, marginRight: 8, borderRadius: 24, backgroundColor: colors.surface },
  insightTab: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 22 },
  insightSelected: { backgroundColor: colors.canvas },
  insightLabel: { color: colors.muted, fontFamily: 'Inter_600SemiBold', fontSize: 13, textAlign: 'center' },
  insightLabelActive: { color: colors.ink, fontFamily: 'Inter_800ExtraBold' },
  discardLink: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  discardText: { color: colors.danger, fontFamily: 'Inter_700Bold', fontSize: 14 },
  detailAction: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  actionIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  actionCopy: { flex: 1, minWidth: 0, gap: 2 },
  actionTitle: { color: colors.ink, fontFamily: 'Inter_700Bold', fontSize: 14 },
  detailContent: { paddingHorizontal: 20, gap: 20 },
  detailTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  detailTitle: { color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontSize: 22, letterSpacing: -0.45 },
  detailSub: { color: colors.muted, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 17 },
  detailMap: { height: 176, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(17,17,17,.08)' },
  detailStats: { paddingVertical: 4, gap: 18 },
  detailUnit: { color: colors.muted, fontFamily: 'Inter_700Bold', fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  detailMetric: { fontSize: 20, letterSpacing: -0.5 },
  detailAirHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 5 },
  detailOptions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  optionsBody: { gap: 12 },
  darkPanel: { backgroundColor: '#292929' },
  stat: { flexGrow: 1, minWidth: '28%', paddingHorizontal: 6 },
  stats: { padding: 12, gap: 10, borderRadius: 16, backgroundColor: colors.surface, flexDirection: 'row', flexWrap: 'wrap' },
  metric: { color: colors.ink, fontSize: 18, fontVariant: ['tabular-nums'], fontFamily: 'Inter_700Bold' },
  switchRow: { minHeight: 48, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  alert: { padding: 10, backgroundColor: '#FDEEEF', color: colors.danger, borderRadius: 12 },
  note: { color: colors.muted },
});
