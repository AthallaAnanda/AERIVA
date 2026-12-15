import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { advance, applyCommand, applyFixes, manualDistanceMetres, newDraft, nextRecordingHours, performanceLabel, recentMovementHeading, recordingSplitTimes } from '../src/pivot/recordingModel.ts';
import { createRecordingStore } from '../src/pivot/recordingStore.ts';
import { verifiedGeneration } from '../src/pivot/recordingIdentity.ts';
import { summaryCard, summaryCardSvg } from '../src/pivot/summaryCard.ts';

const epoch = Date.UTC(2026, 11, 10, 0, 0);
const clock = (seconds, run = 'process-a', wall = epoch + seconds * 1000) => ({ wall, tick: seconds * 1000, run });
const fix = (seconds, lon, accuracy = 5) => ({ at: epoch + seconds * 1000, lat: -6.2, lon, accuracy });

test('the GPS direction uses recent movement within a continuous segment', () => {
  const from = { ...fix(0, 179.999), segment: 0 };
  const to = { ...fix(3, -179.999), segment: 0 };
  assert.equal(Math.round(recentMovementHeading([from, to], clock(4).wall)), 90);
  assert.equal(recentMovementHeading([from, to], clock(16).wall), undefined);
  assert.equal(recentMovementHeading([from, { ...to, segment: 1 }], clock(4).wall), undefined);
});

test('recording insights show only upcoming forecast readings and completed kilometre times', () => {
  const hour = (offset, aq) => ({ at: new Date(epoch + offset * 3600_000).toISOString(), aq, heat: null, rain: null });
  const outlook = { area: 'Area', generatedAt: new Date(epoch).toISOString(), hours: [hour(-1, 99), hour(1, 0), hour(2, null), hour(3, 55), hour(6, 70)] };
  assert.deepEqual(nextRecordingHours(outlook, epoch).map(row => row.aq), [0, 55]);
  assert.deepEqual(nextRecordingHours(undefined, epoch), []);
  assert.deepEqual(recordingSplitTimes([]), []);
  assert.deepEqual(recordingSplitTimes([{ movingMs: 380000 }, { movingMs: 740000 }]), [380000, 360000]);
});

test('exported summary cards contain only aggregate metrics and optional modeled AQI', () => {
  const activity = { title: '<script>private-name</script>', sport: 'Brisk walking', startedAt: epoch, id: 'private-id',
    source: 'gps', activeMs: 780000, movingMs: 780000, metres: 2000, routeId: 'private-route',
    checkIn: { rating: 'Tough', tags: [], note: 'private-note' } };
  assert.equal(summaryCard(activity).distance, '2.00');
  const without = summaryCardSvg(activity, 'dark');
  const withAir = summaryCardSvg(activity, 'volt', 37);
  assert.doesNotMatch(without, /US AQI estimate/);
  assert.match(withAir, />37<.*[\s\S]*US AQI estimate/);
  for (const svg of [without, withAir]) {
    assert.doesNotMatch(svg, /private-name|private-id|private-route|private-note|<script>|Tough/);
    assert.equal(svg.includes(String(epoch)), false);
  }
});

test('manual distance accepts explicit decimals without substituting fabricated GPS measurements', () => {
  assert.equal(manualDistanceMetres(''), 0);
  assert.equal(manualDistanceMetres('4,875'), 4875);
  assert.equal(manualDistanceMetres('4.8'), 4800);
  for (const bad of ['-1', '1e3', '4.22.5', '1000.01', 'NaN']) assert.equal(manualDistanceMetres(bad), null);
  assert.equal(performanceLabel('Road running', 4800, 0), '—');
});

test('manual pause keeps wall elapsed separate from active time and recovery never adds unknown time', () => {
  const base = newDraft('id-a', 'Road running', 'gps', clock(0));
  const paused = applyCommand(base, 'pause', clock(10));
  const resumed = applyCommand(paused, 'resume', clock(20));
  const active = advance(resumed, clock(25, 'process-a', epoch - 3600_000));
  assert.equal(active.elapsedMs, 25000);
  assert.equal(active.activeMs, 15000);
  const interrupted = advance(active, clock(1, 'process-b', epoch + 7200_000));
  assert.equal(interrupted.phase, 'interrupted');
  assert.equal(interrupted.activeMs, 15000);
  assert.equal(interrupted.elapsedMs, 25000);
  const next = applyCommand(interrupted, 'resume', clock(2, 'process-b'));
  assert.equal(advance(next, clock(5, 'process-b')).activeMs, 18000);
});

test('GPS rejects duplicates, poor accuracy and jumps and never fills the gap on return', () => {
  const draft = newDraft('id-a', 'Road running', 'gps', clock(0));
  const first = applyFixes(draft, [fix(10,106.80), fix(11,120), fix(15,106.801,200), fix(19,106.8005),
    fix(19,106.8005), fix(70,106.82)], clock(71));
  assert.equal(first.points.length, 3);
  assert.deepEqual(first.points.map(point => point.segment), [0,0,1]);
  assert.equal(first.draft.gaps, 1);
  assert.ok(first.draft.metres >= 54 && first.draft.metres < 57);
  assert.equal(first.draft.movingMs, 9000);
  const duration = applyCommand(first.draft, 'duration', clock(75));
  assert.equal(applyFixes(duration, [fix(76,106.821)], clock(78)).draft.metres, duration.metres);
  assert.equal(performanceLabel('Cycling', 1000, 180000), '20.0 km/h');
  assert.equal(performanceLabel('Road running', 0, 10000), '—');
});

test('stationary auto-pause uses actual fixes and stops excluding time once the signal is stale', () => {
  const store = newDraft('id-a', 'Brisk walking', 'gps', clock(0), { autoPause: true });
  const quiet = applyFixes(store, [fix(1,106.8), fix(2,106.8), fix(18,106.8)], clock(18)).draft;
  assert.equal(quiet.autoPaused, true);
  assert.equal(advance(quiet, clock(48)).activeMs, quiet.activeMs);
  assert.equal(advance(quiet, clock(60)).activeMs, quiet.activeMs + 12000);
});

async function sqlite(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  let failDelete = false;
  let failImport = false;
  const store = await createRecordingStore({
    execAsync: async sql => db.exec(sql),
    runAsync: async (sql, ...params) => {
      if (failDelete && sql.startsWith('DELETE FROM draft')) throw new Error('injected disk failure');
      if (failImport && sql.startsWith('INSERT INTO activity_import')) throw new Error('injected claim failure');
      return db.prepare(sql).run(...params);
    },
    getFirstAsync: async (sql, ...params) => db.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql, ...params) => db.prepare(sql).all(...params),
  });
  return { store, fail: on => { failDelete = on; }, failImport: on => { failImport = on; } };
}

test('transactional SQLite save is idempotent and a failed commit leaves the draft and trace intact', async t => {
  const { store, fail } = await sqlite(t);
  await store.create('owner-a', newDraft('draft-a', 'Road running', 'gps', clock(0)));
  await assert.rejects(store.create('owner-b', newDraft('draft-b', 'Cycling', 'gps', clock(0))));
  await store.locations('owner-a','draft-a',[fix(4,106.8),fix(12,106.8004)],clock(12));
  await store.command('owner-a','draft-a','finish',clock(15));
  fail(true);
  await assert.rejects(store.save('owner-a','draft-a','Morning run'), /injected disk failure/);
  assert.equal((await store.draft('owner-a')).phase,'review');
  assert.equal((await store.trace('owner-a','draft-a')).length,2);
  assert.deepEqual(await store.list('owner-a'),[]);
  fail(false);
  const saves = await Promise.all([store.save('owner-a','draft-a','Morning run'),store.save('owner-a','draft-a','Duplicate')]);
  assert.deepEqual(saves[0],saves[1]);
  assert.equal(saves[0].source,'gps');
  assert.equal(await store.draft('owner-a'),null);
  assert.equal((await store.list('owner-a')).length,1);
  assert.equal((await store.overviewTrace('owner-a','draft-a')).length,2);
  assert.deepEqual(await store.trace('owner-b','draft-a'),[]);
  assert.deepEqual(await store.overviewTrace('owner-b','draft-a'),[]);
  await store.remove('owner-b','draft-a');
  assert.equal((await store.list('owner-a')).length,1);
  await store.remove('owner-a','draft-a');
  assert.deepEqual(await store.trace('owner-a','draft-a'),[]);
});

test('cold start interrupts the old run and late callbacks cannot write into an interrupted or discarded draft', async t => {
  const { store } = await sqlite(t);
  await store.create('owner',newDraft('id','Road running','gps',clock(0)));
  await store.locations('owner','id',[fix(2,106.8)],clock(2));
  await store.interruptOtherRun(clock(15,'restarted'));
  await store.locations('owner','id',[fix(16,106.81)],clock(16,'restarted'));
  assert.equal((await store.draft('owner')).phase,'interrupted');
  assert.equal((await store.trace('owner','id')).length,1);
  await store.discard('owner','id');
  assert.equal(await store.draft('owner'),null);
  assert.deepEqual(await store.trace('owner','id'),[]);
});

test('private check-ins update only the selected owner activity without changing its metrics', async t => {
  const { store } = await sqlite(t);
  await store.create('owner-a', newDraft('id', 'Brisk walking', 'duration', clock(0)));
  await store.command('owner-a', 'id', 'finish', clock(60));
  const original = await store.save('owner-a', 'id', 'Evening walk');
  const checkIn = { rating: 'Okay', tags: ['Humidity'], note: 'Private note' };
  assert.equal(await store.saveCheckIn('owner-b', 'id', checkIn), false);
  assert.deepEqual(await store.detail('owner-a', 'id'), original);
  assert.equal(await store.saveCheckIn('owner-a', 'id', checkIn), true);
  assert.deepEqual(await store.detail('owner-a', 'id'), { ...original, checkIn });
  assert.deepEqual(await store.list('owner-b'), []);
  assert.deepEqual(await store.publications('owner-a'), []);
});

test('monthly distance targets are owner scoped and never default to a demo goal', async t => {
  const { store } = await sqlite(t);
  assert.equal(await store.monthlyGoal('owner-a'), null);
  await store.putMonthlyGoal('owner-a', 25000);
  await store.putMonthlyGoal('owner-b', 80000);
  assert.equal(await store.monthlyGoal('owner-a'), 25000);
  await assert.rejects(store.putMonthlyGoal('owner-a', 0));
  await store.putMonthlyGoal('owner-a', null);
  assert.equal(await store.monthlyGoal('owner-a'), null);
  assert.equal(await store.monthlyGoal('owner-b'), 80000);
});

test('explicit air estimates update only the selected owner’s saved GPS activity', async t => {
  const { store } = await sqlite(t);
  await store.create('owner-a', newDraft('id-air', 'Road running', 'gps', clock(0)));
  await store.locations('owner-a', 'id-air', [fix(4,106.8), fix(12,106.8004)], clock(12));
  await store.command('owner-a', 'id-air', 'finish', clock(15));
  const activity = await store.save('owner-a', 'id-air', 'Morning run');
  const routeAir = { coverage: 0.8, pmCoverage: 0, traced: 0.8, aq: 51, pm25: null, categoryMs: [0, 8000, 0, 0, 0, 0],
    splits: [], checkedAt: '2026-12-10T07:00:00Z' };
  assert.equal(await store.saveRouteAir('owner-b', 'id-air', routeAir), false);
  assert.deepEqual(await store.detail('owner-a', 'id-air'), activity);
  assert.equal(await store.saveRouteAir('owner-a', 'id-air', routeAir), true);
  assert.deepEqual((await store.list('owner-a'))[0], { ...activity, routeAir });
  assert.equal((await store.trace('owner-a', 'id-air')).length, 2);
  assert.deepEqual(await store.trace('owner-b', 'id-air'), []);
});

test('legacy import is explicit, one-time and cannot reassign a claimed journal to another owner', async t => {
  const { store } = await sqlite(t);
  const row = { id:'legacy:1', title:'Legacy run', sport:'Lari', source:'legacy', startedAt:epoch-300000, endedAt:epoch,
    elapsedMs:300000, activeMs:300000, movingMs:0, metres:0, gaps:0, laps:[], splits:[], checkIn:{rating:'Nyaman',tags:[]} };
  assert.equal(await store.importLegacy('owner-a','source-id',[row]),1);
  assert.equal(await store.importLegacy('owner-a','source-id',[row]),0);
  await assert.rejects(store.importLegacy('owner-b','source-id',[row]), /different local owner/);
  assert.equal((await store.list('owner-a'))[0].checkIn.rating,'Nyaman');
  assert.deepEqual(await store.trace('owner-a',row.id),[]);
  assert.deepEqual(await store.list('owner-b'),[]);
});

test('account ownership is fenced by the verified account generation, not by reusable email or row ID alone', () => {
  const token = (sub, generation) => `fake.${Buffer.from(JSON.stringify({ sub, iss:'AERIVA', session_key:generation })).toString('base64url')}.signature`;
  assert.notEqual(verifiedGeneration(token('5','a'.repeat(32)),5),verifiedGeneration(token('5','b'.repeat(32)),5));
  assert.equal(verifiedGeneration(token('5','a'.repeat(32)),6),null);
  assert.equal(verifiedGeneration(token('5',null),5),null);
  assert.equal(verifiedGeneration('not-a-token',5),null);
});

test('Android can derive the same account generation without browser atob', () => {
  const generation = 'a'.repeat(32);
  const issuer = 'AERIVA Core API';
  const token = claims => `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;
  const existing = globalThis.atob;
  try {
    globalThis.atob = undefined;
    assert.equal(verifiedGeneration(token({ sub:'5', iss:issuer, session_key:generation }),5),
      JSON.stringify([issuer,5,generation]));
    assert.equal(verifiedGeneration(token({ sub:'5', iss:issuer }),5),null);
    assert.equal(verifiedGeneration('header.a.signature',5),null);
  } finally {
    globalThis.atob = existing;
  }
});

test('private routes copy only geometry and stay isolated from other owners and the source activity', async t => {
  const { store } = await sqlite(t);
  const forecast = { area: 'Test area', generatedAt: '2026-12-10T00:00:00Z', forHour: '2026-12-10T01:00:00Z',
    aq: 45, pm25: null, heat: null, uv: null, rainChance: null };
  await store.create('owner-a', newDraft('source', 'Road running', 'gps', clock(0), { forecast }));
  await store.locations('owner-a', 'source', [fix(3,106.8),fix(8,106.8002),fix(80,106.802),fix(90,106.8024)], clock(90));
  await store.command('owner-a','source','finish',clock(91));
  const saved = await store.save('owner-a','source','Real GPS route');
  assert.deepEqual(saved.forecast, forecast);
  assert.equal((await store.analysisTrace('owner-a','source')).length, 4);
  assert.deepEqual(await store.analysisTrace('owner-b','source'), []);
  assert.equal(await store.saveRoute('owner-b','source'), null);
  const copy = await store.saveRoute('owner-a','source');
  assert.deepEqual(copy.points.map(point => point.segment), [0,0,1,1]);
  assert.deepEqual(Object.keys(copy.points[0]).sort(), ['lat','lon','segment']);
  assert.deepEqual(await store.saveRoute('owner-a','source'), copy);
  const map = { attribution: 'Test map edition', tiles: { '14/1/2': 'data:image/png;base64,iVBORw0KGgo=' } };
  assert.equal(await store.putRouteMap('owner-b','source',map), false);
  assert.equal(await store.putRouteMap('owner-a','source',map), true);
  assert.deepEqual(await store.routeMap('owner-a','source'), map);
  assert.equal(await store.routeMap('owner-b','source'), null);
  await store.removeRoute('owner-b', 'source');
  assert.equal((await store.routes('owner-a')).length,1);
  await store.remove('owner-a', 'source');
  assert.deepEqual(await store.analysisTrace('owner-a', 'source'), []);
  assert.deepEqual(await store.route('owner-a', 'source'), copy);
  await store.removeRoute('owner-a', 'source');
  assert.equal(await store.route('owner-a', 'source'), null);
  assert.equal(await store.routeMap('owner-a', 'source'), null);
});

test('activity-file import is atomic across metadata, points, samples and duplicate claims', async t => {
  const { store, failImport } = await sqlite(t);
  const input = { activity: { source: 'imported', importFormat: 'fit', sport: 'Cycling', startedAt: epoch, endedAt: epoch + 10_000,
    elapsedMs: 10_000, activeMs: 10_000, movingMs: 0, metres: 0, gaps: 0, laps: [], splits: [] },
  points: [{ ...fix(0, 106.8), segment: 0, metres: 0, movingMs: 0 }], sensors: [{ at: epoch, bpm: 145 }], identity: 'ignored by storage', gaps: 0 };
  failImport(true);
  await assert.rejects(store.importFile('alice', 'test', 'Failed import', 'f'.repeat(64), input), /injected claim failure/);
  assert.deepEqual(await store.list('alice'), []);
  assert.deepEqual(await store.trace('alice','test'), []);
  assert.deepEqual(await store.sensors('alice','test'), []);
  failImport(false);
  const first = await store.importFile('alice', 'one', 'Indoor workout', 'f'.repeat(64), input);
  const retry = await store.importFile('alice', 'two', 'Duplicate', 'f'.repeat(64), input);
  assert.equal(first.repeated, false);
  assert.deepEqual(retry, { activity: first.activity, repeated: true });
  assert.deepEqual(await store.sensors('alice', 'one'), input.sensors);
  assert.deepEqual(await store.sensors('bob', 'one'), []);
  await store.remove('alice', 'one');
  assert.deepEqual(await store.sensors('alice', 'one'), []);
  assert.equal((await store.importFile('alice', 'three', 'New explicit import', 'f'.repeat(64), input)).repeated, false);
});

test('Bluetooth samples reject paused and late callbacks independently of the GPS trace', async t => {
  const { store } = await sqlite(t);
  await store.create('a', newDraft('draft', 'Road running', 'gps', clock(0)));
  await store.locations('a', 'draft', [fix(5, 106.8), fix(10, 106.8002)], clock(10));
  await store.heartRate('a', 'draft', epoch + 5_000, 123);
  await store.heartRate('a', 'draft', epoch + 6_000, 134);
  await store.heartRate('b', 'draft', epoch + 15_000, 150);
  await store.command('a', 'draft', 'pause', clock(15));
  await store.heartRate('a', 'draft', epoch + 16_000, 140);
  await store.command('a', 'draft', 'finish', clock(25));
  await store.save('a', 'draft', 'A');
  await store.heartRate('a', 'draft', epoch + 26_000, 142);
  assert.deepEqual(await store.sensors('a', 'draft'), [{ at: epoch + 5000, bpm: 123 }]);
  assert.equal((await store.trace('a', 'draft')).length, 2);
  await store.remove('a', 'draft');
  assert.deepEqual(await store.sensors('a', 'draft'), []);
});

test('a pending publication fences deletion until verified withdrawal, not until a network request starts', async t => {
  const { store } = await sqlite(t);
  await store.create('owner', newDraft('draft', 'Road running', 'gps', clock(0)));
  await store.locations('owner', 'draft', [fix(4, 106.8), fix(14, 106.8004)], clock(14));
  await store.command('owner', 'draft', 'finish', clock(75));
  await store.save('owner', 'draft', 'private name');
  assert.equal(await store.markPublication('another', 'draft', 'sun'), null);
  const mark = await store.markPublication('owner', 'draft', 'sun');
  assert.ok(mark);
  assert.deepEqual(await store.markPublication('owner', 'draft', 'night'), mark);
  await assert.rejects(store.remove('owner', 'draft'), /Withdraw/);
  await store.clearPublication('another', 'draft');
  await assert.rejects(store.remove('owner', 'draft'), /Withdraw/);
  await store.clearPublication('owner', 'draft');
  await store.remove('owner', 'draft');
  assert.equal(await store.detail('owner', 'draft'), null);
});
