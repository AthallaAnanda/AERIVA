import { useEffect, useRef, useState } from 'react';
import { Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError, getRouteAir, hasRouteAirUrl } from '../ApiService';
import { localClock, localDay } from '../domain';
import { Button, colors, Label, Page, Row } from './PivotUI';
import { RouteMap } from './RouteMap';
import { cellKey, routeAirCoverage, routeAirPlan, summarizeRouteAir } from './routeAir';
import { routeOffset } from './routeGeometry';
import type { LocalRoute } from './routeGeometry';
import { noSignalMs } from './recordingModel';
import type { ForecastSnapshot, Point, SavedActivity } from './recordingModel';
import type { Recorder } from './useRecorder';
import { configuredMap, fetchOfflineMap } from './routeTiles';
import type { OfflineMap } from './routeTiles';

export function useLocalRoute(recorder: Recorder, id?: string) {
  const load = recorder.loadRoute;
  const loadMap = recorder.loadRouteMap;
  const [result, setResult] = useState<{ id: string; route?: LocalRoute; map?: OfflineMap }>();
  useEffect(() => {
    if (!id) return;
    let active = true;
    void Promise.all([load(id), loadMap(id).catch(() => null)])
      .then(([route, map]) => { if (active) setResult({ id, route: route ?? undefined, map: map ?? undefined }); })
      .catch(() => { if (active) setResult({ id }); });
    return () => { active = false; };
  }, [id, load, loadMap]);
  return { route: result?.id === id ? result?.route : undefined, map: result?.id === id ? result?.map : undefined,
    loading: Boolean(id && result?.id !== id) };
}

export function LocalRoutesScreen({ recorder, back, open }: { recorder: Recorder; back: () => void; open: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const matching = recorder.routes.filter(route =>
    `${route.title} ${route.sport}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <Page title="Routes & navigation" subtitle="Private · On this device" back={back}>
    {!recorder.enabled ? <Label muted>Private routes require the AERIVA native build and a verified device account.</Label>
      : recorder.loading ? <Label muted>Opening saved routes…</Label>
      : !recorder.routes.length ? <Label muted>No routes saved yet. Open a saved activity with GPS and select “Save as private route”.</Label>
      : <>
        <TextInput accessibilityLabel="Search private routes" placeholder="Route title or sport" placeholderTextColor={colors.muted}
          value={search} onChangeText={setSearch} style={s.input} />
        {matching.map(route => <Row key={route.id} title={route.title} subtitle={`${route.sport} · ${distance(route.metres)}`}
          onPress={() => open(route.id)} />)}
        {!matching.length && <Label muted>No saved routes match your search.</Label>}
      </>}
    {!!recorder.error && <Text accessibilityRole="alert" style={s.error}>{recorder.error}</Text>}
  </Page>;
}

const distance = (metres: number) => `${(metres / 1000).toFixed(2)} km`;
export function LocalRouteScreen({ id, recorder, back, prepare }: { id: string; recorder: Recorder; back: () => void; prepare: (route: LocalRoute) => void }) {
  const { route, map, loading } = useLocalRoute(recorder, id);
  const [confirm, setConfirm] = useState(false);
  const [replacement, setReplacement] = useState<OfflineMap | null>();
  const [progress, setProgress] = useState('');
  const [failure, setFailure] = useState('');
  const download = useRef<AbortController | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; download.current?.abort(); };
  }, []);
  if (!route) return <Page title="Private route" back={back}><Label muted>{loading ? 'Opening route…' : 'This route is unavailable.'}</Label></Page>;
  const offline = replacement === undefined ? map : replacement ?? undefined;
  const getMap = async () => {
    if (!configuredMap?.offline || download.current) return;
    const request = new AbortController();
    download.current = request;
    setFailure('');
    const timer = setTimeout(() => request.abort(), 45_000);
    try {
      const result = await fetchOfflineMap(configuredMap, route.points, request.signal, (n, total) => {
        if (active.current && !request.signal.aborted) setProgress(`Downloading ${n} of ${total} map tiles`);
      });
      if (active.current && !request.signal.aborted && await recorder.saveRouteMap(route.id, result) && active.current) {
        setReplacement(result);
      }
    } catch {
      if (active.current) setFailure('Offline map download did not finish. The route is still saved.');
    } finally {
      clearTimeout(timer);
      request.abort();
      download.current = null;
      if (active.current) setProgress('');
    }
  };
  return <Page title={route.title} subtitle={`${route.sport} · ${distance(route.metres)} · Private`} back={back}>
    <RouteMap planned={route.points} offline={offline} />
    <Label muted>Saved geometry is available offline. AERIVA shows your position relative to the route when recording GPS. It does not provide turn-by-turn directions or reroute you.</Label>
    {offline ? <Button secondary disabled={recorder.busy} onPress={() => void recorder.removeRouteMap(id).then(ok => { if (ok) setReplacement(null); })}>
      Delete offline basemap
    </Button> : progress ? <>
      <Text accessibilityLiveRegion="polite">{progress}</Text>
      <Button secondary onPress={() => download.current?.abort()}>Cancel download</Button>
    </> : configuredMap?.offline ? <>
      <Label muted small>The provider receives the surrounding tile area. Downloads are limited to 48 tiles, 4 MiB and nearby zoom levels.</Label>
      <Button secondary disabled={recorder.busy} onPress={() => void getMap()}>Download offline basemap</Button>
    </> : <Label muted small>Offline basemap downloads need a configured provider that permits them.</Label>}
    {!!failure && <Text accessibilityRole="alert" style={s.error}>{failure}</Text>}
    <Button onPress={() => prepare(route)}>Prepare to follow route</Button>
    {confirm ? <>
      <Label muted>Remove this route copy and its offline basemap? The original activity and its GPS trace will stay in Activity.</Label>
      <Button danger disabled={recorder.busy} onPress={() => void recorder.removeRoute(id).then(ok => { if (ok) back(); })}>Remove private route</Button>
      <Button secondary onPress={() => setConfirm(false)}>Keep route</Button>
    </> : <Button danger onPress={() => setConfirm(true)}>Remove route…</Button>}
    {!!recorder.error && <Text accessibilityRole="alert" style={s.error}>{recorder.error}</Text>}
  </Page>;
}

export function RouteStatus({ planned, position, paused, gps }: { planned: LocalRoute; position?: Point; paused: boolean; gps: boolean }) {
  if (!gps) return <Label light small>Route guidance requires GPS; the saved route is shown for reference.</Label>;
  if (paused) return <Label light small>Route guidance is paused.</Label>;
  if (!position || Date.now() - position.at > noSignalMs || position.accuracy === null || position.accuracy > 30) {
    return <Label light small>Waiting for an accurate GPS position to compare with this route.</Label>;
  }
  const offset = routeOffset(planned.points, position);
  return <Label light small>{offset == null ? 'Route direction unavailable.'
    : offset > 65 + position.accuracy ? `Away from saved route · about ${Math.round(offset / 10) * 10} m from the mapped line`
    : 'Near saved route · GPS estimate'}</Label>;
}

export function SnapshotReadings({ forecast, light }: { forecast?: ForecastSnapshot; light?: boolean }) {
  if (!forecast) return <Label light={light} muted={!light} small>No starting-area forecast was saved.</Label>;
  const hour = Date.parse(forecast.forHour), generated = Date.parse(forecast.generatedAt);
  return <View style={{ gap: 5 }}>
    <Label light={light}>Selected area forecast · {forecast.area}</Label>
    <Label light={light} muted={!light} small>{`For ${localDay(hour)} ${localClock(hour)} WIB · Open-Meteo/CAMS data checked ${localDay(generated)} ${localClock(generated)} WIB`}</Label>
    <Label light={light} small>{`${forecast.aq ?? '—'} US AQI · PM2.5 ${forecast.pm25 ?? '—'} µg/m³ · Feels like ${forecast.heat ?? '—'}°C · UV ${forecast.uv ?? '—'} · Rain chance ${forecast.rainChance ?? '—'}%`}</Label>
  </View>;
}

const categories = ['0–50', '51–100', '101–150', '151–200', '201–300', '301+'];
const percent = (fraction: number) => `${Math.floor(fraction * 100 + 1e-8)}%`;
const duration = (ms: number) => ms > 0 && ms < 60_000 ? '<1 min' : `${Math.round(ms / 60_000)} min`;
export function ActivityAirPanel({ activity, hasGps, token, load, save }: {
  activity: SavedActivity; hasGps: boolean; token?: string; load: Recorder['loadAnalysisTrace']; save: Recorder['saveRouteAir'];
}) {
  const [busy, setBusy] = useState(false);
  const result = activity.routeAir;
  const [error, setError] = useState('');
  const [shareError, setShareError] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  if (!result && !hasGps) return <Row title="Air along route" subtitle="No recorded GPS route. Area forecasts and route analysis are separate." />;
  if (!result && !hasRouteAirUrl) return <Row title="Air along route" subtitle="Route-air service is not configured." />;
  const analyse = async () => {
    if (!token || busy) return;
    setBusy(true); setError('');
    try {
      const plan = routeAirPlan(await load(activity.id), activity);
      if (!active.current) return;
      if (!plan.blocks.size) { setError('No continuous GPS time was available for analysis.'); return; }
      // Budget by observed time, but keep all blocks in the local denominator.
      const days = new Map<number, number>();
      const cells = [...plan.blocks.values()].sort((a, b) => b.ms - a.ms).filter(cell => {
        const day = Math.floor(cell.at / 86400000);
        if (!days.has(day) && days.size >= 4) return false;
        days.set(day, 1);
        return true;
      }).slice(0, 32).map(({ row, col, at }) => ({ row, col, at })).sort((a, b) => cellKey(a).localeCompare(cellKey(b)));
      const source = await getRouteAir(token, cells);
      if (!active.current) return;
      const summary = summarizeRouteAir(plan, source.readings);
      const saved = await save(activity.id, { ...summary, checkedAt: source.checkedAt });
      if (!saved && active.current) setError('The route-air estimate could not be saved.');
    } catch (failure) {
      if (active.current) setError(failure instanceof ApiError && failure.status === 401 ? 'Sign in again to load route air.'
        : failure instanceof ApiError && failure.status === 429 ? 'Route air is rate-limited. Try again in a minute.'
        : 'Route air could not be calculated. Your GPS data is still on this device.');
    } finally { if (active.current) setBusy(false); }
  };
  return <View style={s.box}>
    <Label>Air along route</Label>
    {hasGps && hasRouteAirUrl && <>
      <Label muted small>Only coarse model cells and time blocks are requested, not your raw GPS trail.</Label>
      {!token && <Label muted>Sign in to check the route-air model.</Label>}
      <Button secondary disabled={!token || busy} onPress={() => void analyse()}>
        {busy ? 'Checking route air…' : result ? 'Recheck route air' : 'Analyse route air'}
      </Button>
    </>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {result && <>
      <Label>{result.aq == null ? 'Not enough coverage to estimate a session AQI' : `${result.aq} average US AQI · model estimate`}</Label>
      <Label muted small>{`US AQI coverage ${percent(result.coverage)} · trace time ${percent(result.traced)} · based on elapsed session time`}</Label>
      {result.pm25 != null && <Label small>{`PM2.5 ${result.pm25} µg/m³ · coverage ${percent(result.pmCoverage)}`}</Label>}
      <Label muted small>{`CAMS Global via Open-Meteo · approx. 45 km / 3 hours · data checked ${localDay(Date.parse(result.checkedAt))} ${localClock(Date.parse(result.checkedAt))} WIB`}</Label>
      <Label muted small>{`Session estimates require ${percent(routeAirCoverage)} coverage. This is not a measurement of personal exposure or the original forecast.`}</Label>
      {result.categoryMs?.map((ms, index) => ms > 0 && <View key={categories[index]} style={s.barLine}>
        <Label small>{`${categories[index]} US AQI · ${duration(ms)}`}</Label>
        <View style={s.barTrack}><View style={[s.bar, { width: percent(ms / result.categoryMs!.reduce((sum, value) => sum + value, 0)) }]} /></View>
      </View>)}
      {result.aq != null && <Button secondary onPress={() => {
        setShareError(false);
        void Share.share({ message: `AERIVA session air: ${result.aq} average US AQI (model estimate, ${percent(result.coverage)} coverage). CAMS Global via Open-Meteo.` })
          .catch(() => setShareError(true));
      }}>Share air summary without route</Button>}
      {shareError && <Label muted>Could not open sharing. Nothing was sent.</Label>}
    </>}
  </View>;
}

const s = StyleSheet.create({
  box: { backgroundColor: colors.surface, padding: 12, borderRadius: 16, gap: 9 },
  error: { color: colors.danger },
  barLine: { gap: 4 },
  barTrack: { height: 5, borderRadius: 8, backgroundColor: colors.line },
  bar: { height: 5, borderRadius: 8, backgroundColor: colors.amber },
  input: { minHeight: 48, fontSize: 16, color: colors.ink, backgroundColor: colors.surface, paddingHorizontal: 12, borderRadius: 12 },
});
