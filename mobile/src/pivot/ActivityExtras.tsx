import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Check, Frown, Lock, Meh, Smile, Wind } from 'lucide-react-native';
import { communityPreview } from '../ApiService';
import { toggle } from '../domain';
import { Button, colors, Field, Label, Note, Page, styles } from './PivotUI';
import { displayTime, performanceLabel } from './recordingModel';
import type { SavedActivity } from './recordingModel';
import type { summarizeRouteAir } from './routeAir';
import type { Recorder } from './useRecorder';
import { shareSummaryCard } from './activityFileDevice';
import { cardThemes, summaryCard, summaryCardSvg } from './summaryCard';
import type { CardTheme } from './summaryCard';

const ratings = [
  ['Comfortable', 'Easy breathing', Smile, 'Nyaman'],
  ['Okay', 'Manageable', Meh, 'Cukup'],
  ['Tough', 'Heavy air', Frown, 'Kurang nyaman'],
] as const;
const tags = ['Heat', 'Stuffy air', 'Humidity', 'Heavy traffic', 'Clear breeze', 'Dry throat'];

export function ShareActivityScreen({ activity, aq, back, community }: {
  activity: SavedActivity; aq?: number; back: () => void; community: () => void;
}) {
  const [theme, setTheme] = useState<CardTheme>('dark');
  const [showAir, setShowAir] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const chosenAir = showAir ? aq : undefined;
  const card = summaryCard(activity, chosenAir);
  const tone = cardThemes[theme];
  if (ready) return <Page title="Activity card ready" subtitle="Your activity is still private. Choose whether to export the card." back={() => setReady(false)} inlineHeader>
    <View style={s.readyIcon}><Check size={28} color={colors.good} /></View>
    <Note>The card contains aggregate metrics only. No map, precise dates, name, or private notes are included.</Note>
    {error && <Note error>{error}</Note>}
    <Button disabled={busy} onPress={() => {
      setError(''); setBusy(true);
      void shareSummaryCard(summaryCardSvg(activity, theme, chosenAir), () => mounted.current)
        .catch(() => { if (mounted.current) setError('Could not open device sharing for this card.'); })
        .finally(() => { if (mounted.current) setBusy(false); });
    }}>Share with another app</Button>
    <Button secondary disabled={busy} onPress={back}>Done</Button>
    <Button secondary disabled={busy} onPress={() => setReady(false)}>Edit share card</Button>
  </Page>;
  return <Page title="Share activity" subtitle="Customize your activity summary card" back={back} inlineHeader>
    <View style={[s.shareCard, { backgroundColor: tone.background }]}>
      <Text style={[s.cardBrand, { color: tone.ink }]}>AERIVA</Text>
      <Text style={[s.cardDistance, { color: tone.ink }]}>{card.distance}</Text>
      <Text style={[s.cardUnit, { color: tone.muted }]}>KILOMETERS</Text>
      <View style={[s.divider, { backgroundColor: tone.muted, opacity: 0.35 }]} />
      <View style={s.wrap}>{card.stats.map(({ label, value }) => <View key={label} style={s.summary}>
        <Text style={[styles.flowLabel, { color: tone.ink }]}>{value}</Text>
        <Text style={[styles.flowBody, { color: tone.muted }]}>{label}</Text>
      </View>)}</View>
    </View>
    <View style={s.shareOption}>
      <Text style={styles.flowLabel}>Card style</Text>
      <View style={s.wrap} accessibilityRole="radiogroup" accessibilityLabel="Card style">
        {(Object.keys(cardThemes) as CardTheme[]).map(value => <Pressable key={value} accessibilityRole="radio"
          accessibilityLabel={`${value} card theme`} aria-checked={theme === value} accessibilityState={{ checked: theme === value }}
          onPress={() => setTheme(value)} style={[s.swatchOuter, theme === value && s.swatchSelected]}>
          <View style={[s.swatch, { backgroundColor: cardThemes[value].background }]} />
        </Pressable>)}
      </View>
    </View>
    <View style={s.divider} />
    <View style={s.shareOption}>
      <View style={s.shareOptionCopy}><Wind size={16} color={colors.ink} />
        <Text style={styles.flowLabel}>Show air quality on card</Text></View>
      <Switch value={showAir} disabled={aq == null} onValueChange={setShowAir} accessibilityLabel="Show air quality on card" />
    </View>
    {aq == null && <Label muted small>No session AQI estimate is available for this card.</Label>}
    <View style={s.divider} />
    <Text style={styles.flowLabel}>Audience</Text>
    <View style={s.shareOptionCopy}><Lock size={14} color={colors.muted} /><Label muted small>Only me until you export. GPS and check-ins are never included.</Label></View>
    {communityPreview && <Button secondary onPress={community}>Share with approved followers in Community</Button>}
    <Button onPress={() => { setError(''); setReady(true); }}>Prepare share card</Button>
  </Page>;
}

export function ComfortScreen({ activity, recorder, back }: { activity: SavedActivity; recorder: Recorder; back: () => void }) {
  const previous = activity.checkIn;
  const [rating, setRating] = useState(() => ratings.find(([label, , , legacy]) =>
    label === previous?.rating || legacy === previous?.rating)?.[0]);
  const [selected, setSelected] = useState(previous?.tags ?? []);
  const [note, setNote] = useState(previous?.note ?? '');
  const [failed, setFailed] = useState(false);
  const options = [...new Set([...tags, ...(previous?.tags ?? [])])];
  return <Page title="Comfort check-in" subtitle={`${activity.title} · Private`} back={back} inlineHeader>
    <Text accessibilityRole="header" style={styles.flowLabel}>How did the air and activity feel?</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel="Comfort rating" style={s.wrap}>
      {ratings.map(([label, subtitle, Icon]) => {
        const checked = label === rating;
        return <Pressable key={label} accessibilityRole="radio" accessibilityLabel={label} accessibilityHint={subtitle}
          aria-checked={checked} accessibilityState={{ checked }} onPress={() => setRating(label)} style={[s.tile, checked && s.selectedTile]}>
          <View style={[s.icon, checked && s.selected]}><Icon size={20} color={checked ? colors.canvas : colors.ink} /></View>
          <Text style={[styles.flowLabel, s.center]}>{label}</Text><Text style={[styles.flowBody, s.center]}>{subtitle}</Text>
        </Pressable>;
      })}
    </View>
    <View style={s.divider} />
    <Text accessibilityRole="header" style={styles.flowLabel}>What stood out?</Text>
    <View style={s.wrap}>
      {options.map(tag => {
        const checked = selected.includes(tag);
        return <Pressable key={tag} accessibilityRole="checkbox" accessibilityLabel={tag} aria-checked={checked} accessibilityState={{ checked }}
          onPress={() => setSelected(list => toggle(list, tag))} style={[s.chip, checked && s.selected]}>
          {checked && <Check size={13} color={colors.canvas} />}
          <Text style={[styles.flowLabel, checked && { color: colors.canvas }]}>{tag}</Text>
        </Pressable>;
      })}
    </View>
    <View style={s.divider} />
    <Field label="Notes (optional)" value={note} onChangeText={setNote} multiline maxLength={500}
      placeholder="How did your breathing feel during the activity?" style={s.note} />
    <Note>Only on this device. Your check-in is not shared to Community.</Note>
    {failed && recorder.error && <Note error>{recorder.error}</Note>}
    <Button disabled={!rating || recorder.busy} onPress={() => {
      setFailed(false);
      if (!rating) return;
      void recorder.saveCheckIn(activity.id, { rating, tags: selected, note: note.trim() || undefined })
        .then(ok => { if (ok) back(); else setFailed(true); });
    }}>Save private check-in</Button>
  </Page>;
}

type RouteAir = ReturnType<typeof summarizeRouteAir>;
export function SplitScreen({ activity, air, back }: { activity: SavedActivity; air?: RouteAir; back: () => void }) {
  const cycling = /cycling/i.test(activity.sport);
  const values = activity.splits.map((split, index) =>
    split.movingMs - (activity.splits[index - 1]?.movingMs ?? 0));
  const slowest = values.reduce((max, value) => Math.max(max, value), 1);
  return <Page title={cycling ? 'Splits & speed' : 'Splits & pace'} subtitle={activity.title} back={back} inlineHeader>
    <View style={s.wrap}>
      {([
        [performanceLabel(activity.sport, activity.metres, activity.movingMs), cycling ? 'Avg speed' : 'Avg pace'],
        [activity.metres ? `${(activity.metres / 1000).toFixed(2)} km` : '—', 'Distance'],
        [air?.aq ?? '—', 'Avg US AQI estimate'],
      ] as const).map(([value, label]) => <View style={s.summary} key={label}>
        <Text style={[styles.flowLabel, s.center]}>{value}</Text><Text style={[styles.flowBody, s.center]}>{label}</Text>
      </View>)}
    </View>
    <View style={s.divider} />
    {!values.length ? <Note>No full kilometre split recorded.</Note> :
      values.map((time, index) => <View key={index} style={s.split}>
        <Label>{`KM ${index + 1}`}</Label>
        <View style={s.splitMetric}>
          <Label>{performanceLabel(activity.sport, 1000, time)}</Label>
          <View style={s.bar}><View style={[s.fill, { width: `${Math.max(0, time / slowest) * 100}%` }]} /></View>
        </View>
        <Label muted small>{air?.splits[index]?.aq == null ? '—' : `${air.splits[index].aq} US AQI`}</Label>
      </View>)}
    {!!activity.laps.length && <>
      <Text accessibilityRole="header" style={styles.flowLabel}>Recorded laps</Text>
      {activity.laps.map((lap, index) => <Label key={index}>
        {`Lap ${index + 1} · ${displayTime(lap.activeMs - (activity.laps[index - 1]?.activeMs ?? 0))}`}
      </Label>)}
    </>}
    {air?.aq != null && <Note>Air quality is a model estimate, not a personal measurement.</Note>}
  </Page>;
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flex: 1, minWidth: 85, minHeight: 100, padding: 8, alignItems: 'center', gap: 5,
    borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.surface },
  selectedTile: { backgroundColor: colors.selected, borderColor: colors.ink },
  icon: { height: 36, width: 36, borderRadius: 18, backgroundColor: colors.canvas, alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: 44, paddingHorizontal: 12, borderRadius: 24, alignItems: 'center', flexDirection: 'row', gap: 6, backgroundColor: colors.surface },
  selected: { backgroundColor: colors.ink },
  center: { textAlign: 'center' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  note: { minHeight: 96, textAlignVertical: 'top' },
  summary: { flexGrow: 1, flexBasis: 80, gap: 3 },
  split: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: 12, padding: 10 },
  splitMetric: { flex: 1, gap: 4 },
  bar: { backgroundColor: colors.line, height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.orange },
  shareCard: { borderRadius: 24, padding: 20, gap: 8 },
  cardBrand: { fontFamily: 'Inter_800ExtraBold', fontSize: 14, letterSpacing: 2 },
  cardDistance: { fontFamily: 'Inter_900Black', fontSize: 57, letterSpacing: -2, fontVariant: ['tabular-nums'] },
  cardUnit: { fontFamily: 'Inter_700Bold', fontSize: 11, letterSpacing: 2 },
  shareOption: { minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  shareOptionCopy: { flexDirection: 'row', flexShrink: 1, alignItems: 'center', gap: 8 },
  swatchOuter: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  swatchSelected: { borderColor: colors.ink },
  swatch: { width: 31, height: 31, borderRadius: 16, borderWidth: 1, borderColor: colors.line },
  readyIcon: { alignSelf: 'center', width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF4EC' },
});
