import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Session } from '../domain';
import { dayTime } from '../domain';
import { manualDistanceMetres, newDraft } from './recordingModel';
import type { Draft, ForecastSnapshot, Intervals, Mode, Point, SavedActivity, Sport } from './recordingModel';
import type { LocalRoute } from './routeGeometry';
import type { OfflineMap } from './routeTiles';
import type { ActivityFile } from './activityFiles';
import type { WeeklyGoal } from './training';
import type { CardDraft } from './communityCard';
import { PublishedActivity } from './recordingStore';
import { gpsHealthy, legacyClaimKey, newActivityId, prepareGps, recorderAvailable, recorderClock, recorderStore,
  recoverRecorder, startGps, stopGps } from './recorder';

class InputError extends Error {}

export async function keepRecorderOnSignOut(owner?: string) {
  if (!owner || !recorderAvailable) return;
  try {
    const store = await recorderStore();
    const draft = await store.draft(owner);
    if (draft?.phase === 'running' || draft?.phase === 'paused') {
      await store.command(owner, draft.id, 'keep', recorderClock());
    }
  } catch {
    // Even if storage is locked or full, signing out must still stop the native location task.
  } finally {
    await stopGps();
  }
}

export function useRecorder(owner?: string) {
  const enabled = recorderAvailable && Boolean(owner);
  const [loading, setLoading] = useState(enabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [gpsUnavailable, setGpsUnavailable] = useState(false);
  const [draft, showDraft] = useState<Draft | null>(null);
  const [history, setHistory] = useState<SavedActivity[]>([]);
  const [monthlyGoal, setMonthlyGoal] = useState<number | null>(null);
  const [routes, setRoutes] = useState<Omit<LocalRoute, 'points'>[]>([]);
  const [publications, setPublications] = useState<{ id: string; card: CardDraft }[]>([]);
  const [trace, setTrace] = useState<Point[]>([]);
  const locked = useRef(false);
  const generation = useRef(0);
  const loadTrace = useCallback(async (id: string) =>
    owner && enabled ? (await recorderStore()).overviewTrace(owner, id) : [], [enabled, owner]);
  const loadAnalysisTrace = useCallback(async (id: string) =>
    owner && enabled ? (await recorderStore()).analysisTrace(owner, id) : [], [enabled, owner]);
  const loadSensors = useCallback(async (id: string) =>
    owner && enabled ? (await recorderStore()).sensors(owner, id) : [], [enabled, owner]);
  const loadWeeklyGoal = useCallback(async () =>
    owner && enabled ? (await recorderStore()).weeklyGoal(owner) : null, [enabled, owner]);
  const loadRoute = useCallback(async (id: string) =>
    owner && enabled ? (await recorderStore()).route(owner, id) : null, [enabled, owner]);
  const loadRouteMap = useCallback(async (id: string) =>
    owner && enabled ? (await recorderStore()).routeMap(owner, id) : null, [enabled, owner]);
  const refresh = useCallback(async (includeHistory = true) => {
    if (!owner || !enabled) return;
    const version = ++generation.current;
    const store = await recorderStore();
    const [current, list, savedRoutes, shared, goal] = await Promise.all([store.draft(owner), includeHistory ? store.list(owner) : undefined,
      includeHistory ? store.routes(owner) : undefined, includeHistory ? store.publications(owner) : undefined,
      includeHistory ? store.monthlyGoal(owner) : undefined]);
    const points = current ? await store.trace(owner, current.id) : [];
    if (version === generation.current) {
      showDraft(current); if (list) setHistory(list); if (savedRoutes) setRoutes(savedRoutes); if (shared) setPublications(shared); setTrace(points);
      if (goal !== undefined) setMonthlyGoal(goal);
    }
  }, [enabled, owner]);
  const reload = useCallback(async () => {
    if (!enabled) return;
    setLoading(true); setError('');
    try { await recoverRecorder(); await refresh(); }
    catch { setError('Local activities could not be opened. Your existing records have not been removed.'); }
    finally { setLoading(false); }
  }, [enabled, refresh]);
  useEffect(() => { void reload(); return () => { generation.current++; }; }, [reload]);

  useEffect(() => {
    if (!owner || !draft || (draft.phase !== 'running' && draft.phase !== 'paused')) return;
    const id = draft.id;
    let checking = false, stopped = false, ticks = 0;
    const update = async (health: boolean) => {
      if (checking || locked.current || stopped) return;
      checking = true;
      try {
        const store = await recorderStore();
        const current = await store.command(owner, id, 'checkpoint', recorderClock());
        if (health && current?.phase === 'running' && current.mode === 'gps' && current.elapsedMs >= 8000 && !await gpsHealthy()) {
          await store.command(owner, id, 'keep', recorderClock());
          await stopGps();
          if (!stopped) setNotice('Location access or the recording service stopped. The draft was kept.');
        }
        if (!stopped) await refresh(false);
      } catch {
        if (!stopped) setError('Could not update your draft. Previously saved points are kept.');
      } finally { checking = false; }
    };
    const timer = setInterval(() => { if (AppState.currentState === 'active') void update(++ticks % 5 === 0); }, 1000);
    const sub = AppState.addEventListener('change', state => { void update(state === 'active'); });
    return () => { stopped = true; clearInterval(timer); sub.remove(); };
  }, [draft?.id, draft?.phase, owner, refresh]);

  async function work<T>(action: (store: Awaited<ReturnType<typeof recorderStore>>, owner: string) => Promise<T>) {
    if (!enabled || !owner || locked.current) return undefined;
    locked.current = true;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await action(await recorderStore(), owner);
      await refresh();
      return result;
    } catch (failure) {
      setError(failure instanceof InputError || failure instanceof PublishedActivity ? failure.message
        : 'Could not complete this action. A saved or recoverable record was not discarded.');
      await refresh().catch(() => undefined);
      return undefined;
    } finally { locked.current = false; setBusy(false); }
  }

  const enableGps = async () => {
    if (await prepareGps()) { setGpsUnavailable(false); return true; }
    setGpsUnavailable(true);
    setNotice('GPS permission or signal is unavailable. You can record duration only or log an activity manually.');
    return false;
  };

  return {
    enabled, unavailableReason: !recorderAvailable ? 'native-build' as const : !owner ? 'account-identity' as const : undefined,
    loading, busy, error, notice, draft, history, monthlyGoal, routes, publications, trace, gpsUnavailable, reload,
    start: (mode: Mode, sport: Sport, autoPause: boolean, planId?: string, routeId?: string, forecast?: ForecastSnapshot,
      intervals?: Intervals, outlook?: Draft['outlook']) => work(async (store, scope) => {
      if (mode === 'gps' && !await enableGps()) return false;
      setGpsUnavailable(false);
       const draft = newDraft(newActivityId(), sport, mode, recorderClock(), { autoPause, planId, routeId, forecast, intervals, outlook });
      await store.create(scope, draft);
      if (mode === 'gps') {
        try { await startGps(); }
        catch {
          await store.command(scope, draft.id, 'keep', recorderClock());
          throw new InputError('GPS recording could not start. The draft is kept; you can continue with duration only.');
        }
      }
      return true;
    }),
    command: (command: 'pause' | 'resume' | 'keep' | 'finish' | 'duration' | 'lap') => work(async (store, scope) => {
      if (!draft) return null;
      const current = await store.draft(scope);
      if (!current || current.id !== draft.id) return null;
      if (command === 'resume' && current.mode === 'gps' && !await enableGps()) return null;
      const next = await store.command(scope, current.id, command, recorderClock());
      if (command === 'resume' && next?.phase === 'running' && next.mode === 'gps') {
        try { await startGps(); }
        catch {
          await store.command(scope, current.id, 'keep', recorderClock());
          throw new InputError('GPS could not resume. Your draft is kept.');
        }
      } else if (next && ['pause', 'keep', 'finish', 'duration'].includes(command)) {
        await stopGps();
      }
      return next;
    }),
    save: (title: string) => work(async (store, scope) => {
      if (!draft) return null;
      if (!title.trim() || title.trim().length > 100) throw new InputError('Enter a title with 1–100 characters.');
      if (draft.activeMs < 1000) throw new InputError('Record at least one second before saving.');
      return store.save(scope, draft.id, title);
    }),
    discard: () => work(async (store, scope) => {
      if (!draft) return false;
      await store.discard(scope, draft.id);
      await stopGps();
      return true;
    }),
    loadTrace, loadAnalysisTrace, loadRoute, loadRouteMap, loadSensors, loadWeeklyGoal,
    recordHeartRate: async (id: string, at: number, bpm: number) => {
      if (enabled && owner) await (await recorderStore()).heartRate(owner, id, at, bpm);
    },
    saveWeeklyGoal: (goal: WeeklyGoal | null) => work((store, scope) => store.putWeeklyGoal(scope, goal).then(() => true)),
    saveMonthlyGoal: (metres: number | null) => work((store, scope) => store.putMonthlyGoal(scope, metres).then(() => true)),
    importFile: (title: string, digest: string, file: ActivityFile) => work(async (store, scope) => {
      if (!title.trim() || title.trim().length > 100 || !/^[a-f0-9]{64}$/.test(digest)) throw new InputError('Enter a valid title (1–100 characters).');
      return store.importFile(scope, newActivityId(), title.trim(), digest, file);
    }),
    saveRoute: (id: string) => work(async (store, scope) => {
      const route = await store.saveRoute(scope, id);
      if (!route) throw new InputError('A saved continuous GPS section is needed. No activity data was changed.');
      return route;
    }),
    removeRoute: (id: string) => work((store, scope) => store.removeRoute(scope, id).then(() => true)),
    saveRouteMap: (id: string, map: OfflineMap) => work(async (store, scope) => {
      try { return await store.putRouteMap(scope, id, map); }
      catch { throw new InputError('Offline map could not be stored. Free up space or remove an older route download.'); }
    }),
    removeRouteMap: (id: string) => work((store, scope) => store.removeRouteMap(scope, id).then(() => true)),
    markPublication: (id: string, theme: CardDraft['theme']) => work((store, scope) => store.markPublication(scope, id, theme)),
    clearPublication: (id: string) => work((store, scope) => store.clearPublication(scope, id).then(() => true)),
    remove: (id: string) => work((store, scope) => store.remove(scope, id).then(() => true)),
    saveCheckIn: (id: string, checkIn: NonNullable<SavedActivity['checkIn']>) => work(async (store, scope) => {
      if (!await store.saveCheckIn(scope, id, checkIn)) throw new InputError('The activity is not saved on this device.');
      return true;
    }),
    saveRouteAir: (id: string, routeAir: NonNullable<SavedActivity['routeAir']>) => work(async (store, scope) => {
      if (!await store.saveRouteAir(scope, id, routeAir)) throw new InputError('The GPS activity is not saved on this device.');
      return true;
    }),
    manual: (id: string, title: string, sport: Sport, day: string, start: string, duration: string, distance: string) => work(async (store, scope) => {
      const startedAt = dayTime(day.trim(), start.trim()), minutes = Number(duration.trim());
      const elapsedMs = minutes * 60_000, endedAt = startedAt + elapsedMs;
      if (!title.trim() || title.trim().length > 100 || !/^\d+$/.test(duration.trim()) ||
          !Number.isFinite(endedAt) || endedAt > Date.now() || minutes <= 0 || minutes > 1440) {
        throw new InputError('Enter a title and a past WIB date, start time and duration (1–1440 minutes).');
      }
      const metres = manualDistanceMetres(distance);
      if (metres == null) throw new InputError('Enter a distance from 0 to 1000 km, or leave it blank.');
      return store.manual(scope, { id, title: title.trim(), sport, source: 'manual',
        startedAt, endedAt, elapsedMs, activeMs: elapsedMs, movingMs: 0, metres, gaps: 0, laps: [], splits: [] });
    }),
    importLegacy: (email: string, rows: Session[]) => work(async (store, scope) => {
      const data = rows.filter(row => typeof row.id === 'string' && row.id && Number.isFinite(row.start) &&
        Number.isFinite(row.end) && row.start < row.end).map((row): SavedActivity => ({
        id: `legacy:${row.id}`, title: row.activity, sport: row.activity, source: 'legacy',
        startedAt: row.start, endedAt: row.end, elapsedMs: row.end - row.start, activeMs: row.end - row.start,
        movingMs: 0, metres: 0, gaps: 0, laps: [], splits: [], area: row.area ?? row.city, planId: row.planId,
        checkIn: row.checkIn ? { rating: row.checkIn.rating, tags: row.checkIn.tags } : undefined,
      }));
      const added = await store.importLegacy(scope, await legacyClaimKey(email), data);
      setNotice(added ? `Copied ${added} older activities. Their original records were kept.` : 'This older log was already copied.');
      return added;
    }),
  };
}

export type Recorder = ReturnType<typeof useRecorder>;
