import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { pickActivityFile, exportActivityFile } from './activityFileDevice';
import { readActivityFile } from './activityFiles';
import type { ActivityFile } from './activityFiles';
import { Button, colors, Label, Page, Row } from './PivotUI';
import { displayTime, performanceLabel, sports } from './recordingModel';
import type { Intervals, SavedActivity, SensorSample, Sport } from './recordingModel';
import { intervalProgress, intervalSettings, personalBests, sensorOverview, weeklyProgress, weekWindow } from './training';
import type { WeeklyGoal } from './training';
import type { Recorder } from './useRecorder';
import { localDay } from '../domain';

function Field({ label, value, set, numeric }: { label: string; value: string; set: (value: string) => void; numeric?: boolean }) {
  return <View style={s.field}>
    <Label muted small>{label}</Label><TextInput accessibilityLabel={label} style={s.input} value={value}
      onChangeText={set} inputMode={numeric ? 'numeric' : 'text'} maxLength={numeric ? 5 : 100} />
  </View>;
}

const boundedError = (failure: unknown, fallback: string) =>
  failure instanceof Error && /^(Select a file|Choose a|This file|The FIT|The activity XML|Archive cannot|Not a |Too many)/.test(failure.message)
    ? failure.message : fallback;

export function ImportActivityScreen({ recorder, sport, back, saved }: { recorder: Recorder; sport: Sport; back: () => void; saved: (id: string) => void }) {
  const [title, setTitle] = useState('');
  const [picked, setPicked] = useState<{ name: string; bytes: Uint8Array }>();
  const [preview, setPreview] = useState<ActivityFile>();
  const [selectedSport, choose] = useState(sport);
  const [selectSport, setSelectSport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [repeated, setRepeated] = useState<string>();
  const validate = (file: { name: string; bytes: Uint8Array }, activity: Sport) => {
    setError(''); setPreview(undefined); setRepeated(undefined);
    try { setPreview(readActivityFile(file.name, file.bytes, activity)); }
    catch (failure) { setError(boundedError(failure, 'Could not read that activity file.')); }
  };
  if (selectSport) return <Page title="Import sport" back={() => setSelectSport(false)}>
    {sports.map(item => <Row key={item} title={item} onPress={() => {
      choose(item); setSelectSport(false); if (picked) validate(picked, item);
    }} />)}
  </Page>;
  return <Page title="Import activity file" subtitle="Private · On this device" back={back}>
    <Label muted>Choose one timestamped GPX, TCX or FIT activity up to 2 MiB. Unsupported samples and gaps are not filled in.</Label>
    {!recorder.enabled ? <Label muted>Import requires the AERIVA Android or iOS development build and a verified device account.</Label>
      : <>
        <Row title="Choose import sport" subtitle={selectedSport} onPress={() => { if (!busy && !recorder.busy) setSelectSport(true); }} />
        <Button secondary disabled={busy || recorder.busy} onPress={() => {
          setBusy(true); setError('');
          void pickActivityFile().then(file => {
            if (!file) return;
            setPicked(file); setTitle(''); validate(file, selectedSport);
          }).catch(failure => setError(boundedError(failure, 'The file could not be opened.'))).finally(() => setBusy(false));
        }}>{busy ? 'Opening file…' : 'Choose activity file'}</Button>
        {preview && <View style={s.card}>
          <Label>{`${preview.activity.importFormat?.toUpperCase()} · ${localDay(preview.activity.startedAt)}`}</Label>
          <Label muted small>{`${displayTime(preview.activity.elapsedMs)} elapsed · ${(preview.activity.metres / 1000).toFixed(2)} km of GPS · ${preview.sensors.length} sensor samples`}</Label>
          {!!preview.gaps && <Label muted small>{`${preview.gaps} gap(s) or invalid sample(s). Check the preview before importing.`}</Label>}
          <Field label="Activity title" value={title} set={setTitle} />
          {repeated ? <>
            <Label muted>This activity is already saved. No duplicate was added.</Label>
            <Button onPress={() => saved(repeated)}>Open existing activity</Button>
          </> : <Button disabled={busy || recorder.busy} onPress={() => {
            setBusy(true); setError('');
            void digestStringAsync(CryptoDigestAlgorithm.SHA256, preview.identity).then(digest =>
              recorder.importFile(title.trim() || `${preview.activity.sport} · ${preview.activity.importFormat?.toUpperCase()}`, digest, preview),
            ).then(result => {
              if (result?.repeated) setRepeated(result.activity.id);
              else if (result) saved(result.activity.id);
            }).catch(() => setError('The activity could not be imported.')).finally(() => setBusy(false));
          }}>Import privately</Button>}
        </View>}
      </>}
    {!!(error || recorder.error) && <Text accessibilityRole="alert" style={s.error}>{error || recorder.error}</Text>}
  </Page>;
}

const metrics: { key: WeeklyGoal['metric']; label: string; unit: string; max: number }[] = [
  { key: 'distance', label: 'Distance', unit: 'km', max: 2000 },
  { key: 'minutes', label: 'Duration', unit: 'min', max: 10080 },
  { key: 'activities', label: 'Activities', unit: 'activities', max: 100 },
];

export function TrainingScreen({ recorder, sport, history, back, prepare }: { recorder: Recorder; sport: Sport; history: SavedActivity[];
  back: () => void; prepare: (sport: Sport, intervals: Intervals) => void }) {
  const [selected, choose] = useState(sport);
  const [picking, setPicking] = useState(false);
  const [goal, setGoal] = useState<WeeklyGoal | null>(null);
  const [ready, setReady] = useState(!recorder.enabled);
  const [metric, setMetric] = useState<WeeklyGoal['metric']>('distance');
  const [target, setTarget] = useState('');
  const [work, setWork] = useState('60');
  const [rest, setRest] = useState('30');
  const [rounds, setRounds] = useState('5');
  const [error, setError] = useState('');
  const load = recorder.loadWeeklyGoal;
  useEffect(() => {
    if (!recorder.enabled) return;
    let active = true;
    void load().then(row => {
      if (!active) return;
      if (row) { setGoal(row); choose(row.sport); setMetric(row.metric); setTarget(String(row.target)); }
      setReady(true);
    }).catch(() => { if (active) setError('Could not read your local goal.'); });
    return () => { active = false; };
  }, [load, recorder.enabled]);
  const best = personalBests(history, selected);
  const option = metrics.find(row => row.key === metric)!;
  const current = metrics.find(row => row.key === goal?.metric);
  const now = Date.now(), week = weekWindow(now);
  if (picking) return <Page title="Training sport" back={() => setPicking(false)}>
    {sports.map(item => <Row key={item} title={item} onPress={() => { choose(item); setPicking(false); }} />)}
  </Page>;
  return <Page title="Training & performance" subtitle={`${localDay(week.start)} to ${localDay(week.end - 1)} · WIB`} back={back}>
    <Row title="Training sport" subtitle={selected} onPress={() => setPicking(true)} />
    <View style={s.card}>
      <Label>Weekly goal</Label>
      {goal && current && <Label>{`${weeklyProgress(history, goal, now).toFixed(goal.metric === 'activities' ? 0 : 1)} / ${goal.target} ${current.unit} · ${goal.sport}`}</Label>}
      {!recorder.enabled ? <Label muted>Training goals are saved on the native device.</Label> : <>
        <View style={s.controls}>{metrics.map(item => <Button key={item.key} secondary={metric !== item.key}
          onPress={() => { setMetric(item.key); setTarget(''); }}>{item.label}</Button>)}</View>
        <Field label={`Weekly target (${option.unit})`} value={target} set={setTarget} numeric />
        <Button disabled={!ready || recorder.busy} onPress={() => {
          const value = /^\d{1,5}$/.test(target.trim()) ? Number(target) : 0;
          if (value < 1 || value > option.max) { setError(`Enter a whole number from 1 to ${option.max}.`); return; }
          setError('');
          const next = { sport: selected, metric, target: value };
          void recorder.saveWeeklyGoal(next).then(ok => { if (ok) setGoal(next); });
        }}>Save weekly goal</Button>
        {goal && <Button secondary disabled={recorder.busy} onPress={() => void recorder.saveWeeklyGoal(null).then(ok => {
          if (ok) { setGoal(null); setTarget(''); }
        })}>Clear weekly goal</Button>}
      </>}
      <Label muted small>Distance uses tracked points. Duration uses recorded active time or covered time for imports. A session counts once in its start week.</Label>
    </View>
    <View style={s.card}>
      <Label>Personal bests · {selected}</Label>
      <Label muted small>On-device GPS only. The fastest kilometre uses moving time and excludes recordings with interruptions.</Label>
      <Row title="Longest GPS activity" subtitle={best.longest ? `${(best.longest.metres / 1000).toFixed(2)} km` : 'No qualifying activity'} />
      <Row title="Best full kilometre" subtitle={best.fastest ? performanceLabel(selected, 1000, best.fastest.movingMs) : 'No qualifying split'} />
    </View>
    <View style={s.card}>
      <Label>Timed intervals</Label>
      <Field label="Work seconds" value={work} set={setWork} numeric />
      <Field label="Rest seconds" value={rest} set={setRest} numeric />
      <Field label="Number of repeats" value={rounds} set={setRounds} numeric />
      <Label muted small>The interval timer follows active recording time and shows the current round in the app.</Label>
      <Button disabled={!recorder.enabled || recorder.busy} onPress={() => {
        const intervals = intervalSettings(work, rest, rounds);
        if (!intervals) { setError('Use 10–1800 work seconds, 5–1800 rest seconds and 1–30 repeats.'); return; }
        setError(''); prepare(selected, intervals);
      }}>Prepare interval workout</Button>
    </View>
    {!!(error || recorder.error) && <Text accessibilityRole="alert" style={s.error}>{error || recorder.error}</Text>}
  </Page>;
}

export function IntervalReadout({ intervals, activeMs, paused, light }: { intervals: Intervals; activeMs: number; paused?: boolean; light?: boolean }) {
  const stage = intervalProgress(intervals, activeMs);
  return <Label light={light}>{stage ? `${paused ? 'Paused · ' : ''}${stage.work ? 'Work' : 'Rest'} ${stage.round}/${intervals.repeats} · ${displayTime(Math.ceil(stage.remainingMs / 1000) * 1000)} left`
    : 'Interval set complete'}</Label>;
}

export function ActivityFilesPanel({ activity, recorder, hasGps }: { activity: SavedActivity; recorder: Recorder; hasGps: boolean }) {
  const [confirm, setConfirm] = useState<'gpx' | 'json'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [samples, setSamples] = useState<SensorSample[]>([]);
  const load = recorder.loadSensors;
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    if (activity.source === 'imported' || activity.source === 'gps' || activity.source === 'duration') {
      void load(activity.id).then(rows => { if (active.current) setSamples(rows); })
      .catch(() => { if (active.current) setError('Could not open the local sensor samples.'); });
    }
    return () => { active.current = false; };
  }, [activity.id, activity.source, load]);
  const unit = { bpm: 'bpm', cadence: 'rpm', watts: 'W' } as const;
  return <View style={s.card}>
    {activity.importFormat && <Label muted small>{`Imported from ${activity.importFormat.toUpperCase()} · not a verified competition result`}</Label>}
    {!!samples.length && <>
      <Label>{activity.source === 'imported' ? 'Imported sensor samples' : 'Bluetooth heart-rate samples'}</Label>
      {sensorOverview(samples).map(metric => <Label key={metric.key} small>{`${metric.count} samples · average ${metric.mean} ${unit[metric.key]} · peak ${metric.peak} ${unit[metric.key]}`}</Label>)}
    </>}
    {confirm ? <>
      <Label muted>{confirm === 'gpx'
        ? 'GPX contains exact GPS coordinates and times. Only send it to someone you trust.'
        : 'This private archive may include exact GPS, sensor and comfort data. Only send it to someone you trust.'}</Label>
      <Button disabled={busy} onPress={() => {
        setBusy(true); setError('');
        void Promise.all([recorder.loadAnalysisTrace(activity.id), confirm === 'json' ? load(activity.id) : Promise.resolve([])])
          .then(([points, sensors]) => exportActivityFile(confirm, activity, points, sensors, () => active.current))
          .then(() => { if (active.current) setConfirm(undefined); })
          .catch(() => { if (active.current) setError('The file could not be exported. The activity is unchanged.'); })
          .finally(() => { if (active.current) setBusy(false); });
      }}>Choose where to export</Button>
      <Button secondary disabled={busy} onPress={() => setConfirm(undefined)}>Cancel export</Button>
    </> : <>
      {hasGps && <Button secondary onPress={() => setConfirm('gpx')}>Export GPX…</Button>}
      <Button secondary onPress={() => setConfirm('json')}>Export private activity archive…</Button>
    </>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </View>;
}

const s = StyleSheet.create({
  field: { gap: 4 }, card: { gap: 10, borderRadius: 16, padding: 12, backgroundColor: colors.surface },
  controls: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  input: { color: colors.ink, backgroundColor: colors.canvas, minHeight: 48, borderRadius: 10, paddingHorizontal: 10, fontSize: 16 },
  error: { color: colors.danger },
});
