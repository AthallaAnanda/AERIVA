import { activityFromDraft, advance, applyCommand, applyFixes } from './recordingModel.ts';
import type { Clock, Draft, Fix, Point, SavedActivity, SensorSample } from './recordingModel.ts';
import { hasRouteLine } from './routeGeometry.ts';
import type { LocalRoute } from './routeGeometry.ts';
import type { OfflineMap } from './routeTiles.ts';
import type { ActivityFile } from './activityFiles.ts';
import type { WeeklyGoal } from './training.ts';
import { projectCard } from './communityCard.ts';
import type { CardDraft } from './communityCard.ts';

export class PublishedActivity extends Error {}

type Value = string | number | null;
export type Sql = {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...values: Value[]): Promise<unknown>;
  getFirstAsync<T>(sql: string, ...values: Value[]): Promise<T | null>;
  getAllAsync<T>(sql: string, ...values: Value[]): Promise<T[]>;
};
type Payload = { payload: string };
const decode = <T>(row: Payload) => JSON.parse(row.payload) as T;

export async function createRecordingStore(db: Sql) {
  await db.execAsync(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS draft (owner TEXT PRIMARY KEY, id TEXT NOT NULL, phase TEXT NOT NULL, payload TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS one_running ON draft(phase) WHERE phase = 'running';
    CREATE TABLE IF NOT EXISTS activity (owner TEXT NOT NULL, id TEXT NOT NULL, started INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(owner,id));
    CREATE INDEX IF NOT EXISTS activity_history ON activity(owner,started DESC);
    CREATE TABLE IF NOT EXISTS point (seq INTEGER PRIMARY KEY, owner TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS points_by_activity ON point(owner,id,seq);
    CREATE TABLE IF NOT EXISTS legacy_import (source TEXT PRIMARY KEY, owner TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS local_route (owner TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL,
      sport TEXT NOT NULL, metres REAL NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(owner,id));
    CREATE TABLE IF NOT EXISTS local_route_map (owner TEXT NOT NULL, id TEXT NOT NULL,
      payload TEXT NOT NULL, PRIMARY KEY(owner,id));
    CREATE TABLE IF NOT EXISTS activity_import (owner TEXT NOT NULL, digest TEXT NOT NULL, id TEXT NOT NULL,
      PRIMARY KEY(owner,digest));
    CREATE TABLE IF NOT EXISTS activity_samples (owner TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY(owner,id));
    CREATE TABLE IF NOT EXISTS heart_sample (owner TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, bpm INTEGER NOT NULL,
      PRIMARY KEY(owner,id,at));
    CREATE TABLE IF NOT EXISTS weekly_goal (owner TEXT PRIMARY KEY, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS monthly_distance_goal (owner TEXT PRIMARY KEY, metres INTEGER NOT NULL CHECK(metres BETWEEN 1 AND 1000000));
    CREATE TABLE IF NOT EXISTS activity_publication (owner TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY(owner,id));
  `);
  let tail = Promise.resolve();
  function serialized<T>(fn: () => Promise<T>) {
    const task = tail.then(fn);
    tail = task.then(() => undefined, () => undefined);
    return task;
  }
  function write<T>(fn: () => Promise<T>) {
    return serialized(async () => {
      await db.execAsync('BEGIN IMMEDIATE');
      try {
        const result = await fn();
        await db.execAsync('COMMIT');
        return result;
      } catch (error) {
        await db.execAsync('ROLLBACK');
        throw error;
      }
    });
  }
  const draftFor = async (owner: string) => {
    const row = await db.getFirstAsync<Payload>('SELECT payload FROM draft WHERE owner = ?', owner);
    return row ? decode<Draft>(row) : null;
  };
  const put = (owner: string, draft: Draft) => db.runAsync(
    `INSERT INTO draft(owner,id,phase,payload) VALUES(?,?,?,?)
     ON CONFLICT(owner) DO UPDATE SET id=excluded.id,phase=excluded.phase,payload=excluded.payload`,
    owner, draft.id, draft.phase, JSON.stringify(draft));
  const insert = (owner: string, activity: SavedActivity) => db.runAsync(
    'INSERT INTO activity(owner,id,started,payload) VALUES(?,?,?,?)',
    owner, activity.id, activity.startedAt, JSON.stringify(activity));
  const find = async (owner: string, id: string) => {
    const row = await db.getFirstAsync<Payload>('SELECT payload FROM activity WHERE owner = ? AND id = ?', owner, id);
    return row ? decode<SavedActivity>(row) : null;
  };
  const overview = async (owner: string, id: string) => (await db.getAllAsync<Payload>(`
    WITH numbered AS (
      SELECT payload, json_extract(payload,'$.segment') AS segment, seq,
        ROW_NUMBER() OVER (ORDER BY seq) AS n, COUNT(*) OVER () AS total
      FROM point WHERE owner=? AND id=?
    ), ordered AS (
      SELECT *, LAG(segment) OVER (ORDER BY seq) AS prev, LEAD(segment) OVER (ORDER BY seq) AS next
      FROM numbered
    )
    SELECT payload FROM ordered
    WHERE n=1 OR n=total OR (n-1) % MAX(1,(total+1999)/2000)=0 OR prev!=segment OR next!=segment
    ORDER BY n LIMIT 8001`, owner, id)).map(decode<Point>);
  const findRoute = async (owner: string, id: string) => {
    const row = await db.getFirstAsync<Payload>('SELECT payload FROM local_route WHERE owner=? AND id=?', owner, id);
    return row ? decode<LocalRoute>(row) : null;
  };
  return {
    draft: (owner: string) => serialized(() => draftFor(owner)),
    create: (owner: string, draft: Draft) => write(async () => {
      if (await draftFor(owner)) throw new Error('Review or discard your existing recording first.');
      await put(owner, draft);
      return draft;
    }),
    command: (owner: string, id: string, command: Parameters<typeof applyCommand>[1] | 'checkpoint', now: Clock) => write(async () => {
      const draft = await draftFor(owner);
      if (!draft || draft.id !== id) return null;
      const next = command === 'checkpoint' ? advance(draft, now) : applyCommand(draft, command, now);
      if (next !== draft) await put(owner, next);
      return next;
    }),
    interruptOtherRun: (now: Clock) => write(async () => {
      for (const row of await db.getAllAsync<Payload & { owner: string }>(
        "SELECT owner,payload FROM draft WHERE phase IN ('running','paused')"
      )) {
        const draft = decode<Draft>(row);
        if (draft.clock.run !== now.run) await put(row.owner, advance(draft, now));
      }
    }),
    locations: (owner: string, id: string, fixes: readonly Fix[], now: Clock) => write(async () => {
      const draft = await draftFor(owner);
      if (!draft || draft.id !== id || draft.phase !== 'running' || draft.mode !== 'gps') return;
      const next = applyFixes(draft, fixes, now);
      for (const point of next.points) {
        await db.runAsync('INSERT INTO point(owner,id,payload) VALUES(?,?,?)', owner, id, JSON.stringify(point));
      }
      if (next.draft !== draft) await put(owner, next.draft);
    }),
    runningGps: () => serialized(async () => {
      const row = await db.getFirstAsync<{ owner: string; payload: string }>("SELECT owner,payload FROM draft WHERE phase='running'");
      if (!row) return null;
      const draft = decode<Draft>(row);
      return draft.mode === 'gps' ? { owner: row.owner, id: draft.id } : null;
    }),
    save: (owner: string, id: string, title: string) => write(async () => {
      const saved = await find(owner, id);
      if (saved) return saved;
      const draft = await draftFor(owner);
      if (!draft || draft.id !== id) throw new Error('The recording draft is no longer on this device.');
      const hasPoints = Boolean(await db.getFirstAsync('SELECT 1 FROM point WHERE owner = ? AND id = ? LIMIT 1', owner, id));
      const activity = activityFromDraft(draft, title, hasPoints);
      await insert(owner, activity);
      await db.runAsync('DELETE FROM draft WHERE owner = ? AND id = ?', owner, id);
      return activity;
    }),
    discard: (owner: string, id: string) => write(async () => {
      if ((await draftFor(owner))?.id !== id) return;
      await db.runAsync('DELETE FROM point WHERE owner = ? AND id = ?', owner, id);
      await db.runAsync('DELETE FROM heart_sample WHERE owner=? AND id=?', owner, id);
      await db.runAsync('DELETE FROM draft WHERE owner = ? AND id = ?', owner, id);
    }),
    remove: (owner: string, id: string) => write(async () => {
      if (!(await find(owner, id))) return;
      if (await db.getFirstAsync('SELECT 1 FROM activity_publication WHERE owner=? AND id=?', owner, id)) {
        throw new PublishedActivity('Withdraw the shared card in Community before deleting this activity.');
      }
      await db.runAsync('DELETE FROM point WHERE owner = ? AND id = ?', owner, id);
      await db.runAsync('DELETE FROM activity_samples WHERE owner=? AND id=?', owner, id);
      await db.runAsync('DELETE FROM activity_import WHERE owner=? AND id=?', owner, id);
      await db.runAsync('DELETE FROM heart_sample WHERE owner=? AND id=?', owner, id);
      await db.runAsync('DELETE FROM activity WHERE owner = ? AND id = ?', owner, id);
    }),
    list: (owner: string) => serialized(async () =>
      (await db.getAllAsync<Payload>('SELECT payload FROM activity WHERE owner = ? ORDER BY started DESC,id', owner)).map(decode<SavedActivity>)),
    detail: (owner: string, id: string) => serialized(() => find(owner, id)),
    saveCheckIn: (owner: string, id: string, checkIn: NonNullable<SavedActivity['checkIn']>) => write(async () => {
      const activity = await find(owner, id);
      if (!activity) return false;
      await db.runAsync('UPDATE activity SET payload=? WHERE owner=? AND id=?',
        JSON.stringify({ ...activity, checkIn }), owner, id);
      return true;
    }),
    saveRouteAir: (owner: string, id: string, routeAir: NonNullable<SavedActivity['routeAir']>) => write(async () => {
      const activity = await find(owner, id);
      if (!activity || (activity.source !== 'gps' && activity.source !== 'imported')) return false;
      await db.runAsync('UPDATE activity SET payload=? WHERE owner=? AND id=?',
        JSON.stringify({ ...activity, routeAir }), owner, id);
      return true;
    }),
    trace: (owner: string, id: string, limit = 1000) => serialized(async () =>
      (await db.getAllAsync<Payload>('SELECT payload FROM point WHERE owner = ? AND id = ? ORDER BY seq DESC LIMIT ?', owner, id, limit))
        .reverse().map(decode<Point>)),
    overviewTrace: (owner: string, id: string) => serialized(() => overview(owner, id)),
    analysisTrace: (owner: string, id: string) => serialized(async () => {
      if (!await find(owner, id)) return [];
      const rows = await db.getAllAsync<Payload>('SELECT payload FROM point WHERE owner=? AND id=? ORDER BY seq LIMIT 60001', owner, id);
      if (rows.length > 60_000) throw new Error('This trace exceeds the on-device analysis limit.');
      return rows.map(decode<Point>);
    }),
    routes: (owner: string) => serialized(() => db.getAllAsync<Omit<LocalRoute, 'points'>>(
      'SELECT id,title,sport,metres FROM local_route WHERE owner=? ORDER BY title,id', owner)),
    route: (owner: string, id: string) => serialized(() => findRoute(owner, id)),
    routeMap: (owner: string, id: string) => serialized(async () => {
      const row = await db.getFirstAsync<Payload>('SELECT payload FROM local_route_map WHERE owner=? AND id=?', owner, id);
      return row ? decode<OfflineMap>(row) : null;
    }),
    putRouteMap: (owner: string, id: string, map: OfflineMap) => write(async () => {
      if (!await findRoute(owner, id)) return false;
      const spaces = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM local_route_map WHERE owner=? AND id!=?', owner, id);
      if ((spaces?.count ?? 0) >= 8) throw new Error('Delete an offline map before storing another.');
      await db.runAsync('INSERT INTO local_route_map(owner,id,payload) VALUES(?,?,?) ON CONFLICT(owner,id) DO UPDATE SET payload=excluded.payload',
        owner, id, JSON.stringify(map));
      return true;
    }),
    removeRouteMap: (owner: string, id: string) => write(async () => {
      await db.runAsync('DELETE FROM local_route_map WHERE owner=? AND id=?', owner, id);
    }),
    saveRoute: (owner: string, id: string) => write(async () => {
      const existing = await findRoute(owner, id);
      if (existing) return existing;
      const activity = await find(owner, id);
      if (!activity || !['gps', 'imported'].includes(activity.source)) return null;
      const points = (await overview(owner, id)).map(({ lat, lon, segment }) => ({ lat, lon, segment }));
      if (points.length > 8000 || !hasRouteLine(points)) return null;
      const route = { id, title: activity.title, sport: activity.sport, metres: activity.metres, points };
      await db.runAsync('INSERT INTO local_route(owner,id,title,sport,metres,payload) VALUES(?,?,?,?,?,?)',
        owner, id, route.title, route.sport, route.metres, JSON.stringify(route));
      return route;
    }),
    removeRoute: (owner: string, id: string) => write(async () => {
      await db.runAsync('DELETE FROM local_route_map WHERE owner=? AND id=?', owner, id);
      await db.runAsync('DELETE FROM local_route WHERE owner=? AND id=?', owner, id);
    }),
    manual: (owner: string, activity: SavedActivity) => write(async () => {
      const saved = await find(owner, activity.id);
      if (saved) return saved;
      await insert(owner, activity);
      return activity;
    }),
    importFile: (owner: string, id: string, title: string, digest: string, file: ActivityFile) => write(async () => {
      const prior = await db.getFirstAsync<{ id: string }>('SELECT id FROM activity_import WHERE owner=? AND digest=?', owner, digest);
      if (prior) {
        const activity = await find(owner, prior.id);
        if (activity) return { activity, repeated: true };
        throw new Error('Import claim is missing its activity.');
      }
      const activity = { ...file.activity, id, title };
      await insert(owner, activity);
      for (let start = 0; start < file.points.length; start += 100) {
        const batch = file.points.slice(start, start + 100);
        await db.runAsync(`INSERT INTO point(owner,id,payload) VALUES ${batch.map(() => '(?,?,?)').join(',')}`,
          ...batch.flatMap(point => [owner, id, JSON.stringify(point)]));
      }
      if (file.sensors.length) await db.runAsync('INSERT INTO activity_samples VALUES(?,?,?)', owner, id, JSON.stringify(file.sensors));
      await db.runAsync('INSERT INTO activity_import VALUES(?,?,?)', owner, digest, id);
      return { activity, repeated: false };
    }),
    sensors: (owner: string, id: string) => serialized(async () => {
      if (!await find(owner, id)) return [];
      const row = await db.getFirstAsync<Payload>('SELECT payload FROM activity_samples WHERE owner=? AND id=?', owner, id);
      return row ? decode<SensorSample[]>(row) : (await db.getAllAsync<{ at: number; bpm: number }>(
        'SELECT at,bpm FROM heart_sample WHERE owner=? AND id=? ORDER BY at LIMIT 17280', owner, id)).map(({ at, bpm }) => ({ at, bpm }));
    }),
    heartRate: (owner: string, id: string, at: number, bpm: number) => write(async () => {
      if (!Number.isSafeInteger(at) || !Number.isInteger(bpm) || bpm < 25 || bpm > 250) return;
      const draft = await draftFor(owner);
      if (draft?.id !== id || draft.phase !== 'running' || at < draft.startedAt || at > draft.startedAt + 86400000) return;
      const last = await db.getFirstAsync<{ at: number }>('SELECT at FROM heart_sample WHERE owner=? AND id=? ORDER BY at DESC LIMIT 1', owner, id);
      if (last && at - last.at < 5000) return;
      await db.runAsync('INSERT INTO heart_sample VALUES(?,?,?,?)', owner, id, at, bpm);
    }),
    weeklyGoal: (owner: string) => serialized(async () => {
      const row = await db.getFirstAsync<Payload>('SELECT payload FROM weekly_goal WHERE owner=?', owner);
      return row ? decode<WeeklyGoal>(row) : null;
    }),
    putWeeklyGoal: (owner: string, goal: WeeklyGoal | null) => write(async () => {
      if (!goal) { await db.runAsync('DELETE FROM weekly_goal WHERE owner=?', owner); return; }
      await db.runAsync('INSERT INTO weekly_goal VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET payload=excluded.payload',
        owner, JSON.stringify(goal));
    }),
    monthlyGoal: (owner: string) => serialized(async () =>
      (await db.getFirstAsync<{ metres: number }>('SELECT metres FROM monthly_distance_goal WHERE owner=?', owner))?.metres ?? null),
    putMonthlyGoal: (owner: string, metres: number | null) => write(async () => {
      if (metres === null) { await db.runAsync('DELETE FROM monthly_distance_goal WHERE owner=?', owner); return; }
      if (!Number.isSafeInteger(metres) || metres < 1 || metres > 1_000_000) throw new Error('Invalid monthly distance goal.');
      await db.runAsync('INSERT INTO monthly_distance_goal VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET metres=excluded.metres',
        owner, metres);
    }),
    publications: (owner: string) => serialized(async () => (await db.getAllAsync<Payload & { id: string }>(
      'SELECT id,payload FROM activity_publication WHERE owner=? ORDER BY id', owner)).map(row => ({ id: row.id, card: decode<CardDraft>(row) }))),
    markPublication: (owner: string, id: string, theme: CardDraft['theme']) => write(async () => {
      const marked = await db.getFirstAsync<Payload>('SELECT payload FROM activity_publication WHERE owner=? AND id=?', owner, id);
      if (marked) return decode<CardDraft>(marked);
      const activity = await find(owner, id);
      const card = activity && projectCard(activity, theme);
      if (!card) return null;
      await db.runAsync('INSERT INTO activity_publication VALUES(?,?,?)', owner, id, JSON.stringify(card));
      return card;
    }),
    clearPublication: (owner: string, id: string) => write(async () => {
      await db.runAsync('DELETE FROM activity_publication WHERE owner=? AND id=?', owner, id);
    }),
    importLegacy: (owner: string, source: string, activities: readonly SavedActivity[]) => write(async () => {
      const claim = await db.getFirstAsync<{ owner: string }>('SELECT owner FROM legacy_import WHERE source = ?', source);
      if (claim && claim.owner !== owner) throw new Error('This older activity log is linked to a different local owner.');
      if (claim) return 0;
      for (const entry of activities) {
        if (!(await find(owner, entry.id))) await insert(owner, entry);
      }
      await db.runAsync('INSERT INTO legacy_import(source,owner) VALUES(?,?)', source, owner);
      return activities.length;
    }),
  };
}

export type RecordingStore = Awaited<ReturnType<typeof createRecordingStore>>;
