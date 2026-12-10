import assert from 'node:assert/strict';
import test from 'node:test';
import { cellKey, routeAirPlan, summarizeRouteAir } from '../src/pivot/routeAir.ts';
import { fitMap, hasRouteLine, project, routeOffset, scaledTiles, shiftMap, visibleTiles, world, zoomMap } from '../src/pivot/routeGeometry.ts';
import { fetchOfflineMap, mapProvider, routeTilePlan, tileKey } from '../src/pivot/routeTiles.ts';

const epoch = Date.UTC(2026, 11, 10);
const fix = (seconds, lon, metres, segment = 0) => ({
  lat: -6.408, lon, at: epoch + seconds * 1000, accuracy: 5, metres, movingMs: seconds * 1000, segment,
});
const activity = (seconds, splitCount = 0) => ({
  startedAt: epoch, endedAt: epoch + seconds * 1000, elapsedMs: seconds * 1000, splits: Array(splitCount).fill({}),
});
const full = (plan, aq = 80, pm25 = 28) => [...plan.blocks.values()].map(cell => ({ ...cell, aq, pm25 }));

test('model coalesces points in the same 0.4 degree / three-hour cell independent of point density', () => {
  const plan = routeAirPlan([fix(0, 106.8, 0), fix(4, 106.8006, 50), fix(26, 106.804, 300), fix(55, 106.808, 500)], activity(55));
  assert.equal(plan.blocks.size, 1);
  assert.equal(plan.tracedMs, 55000);
  const [block] = plan.blocks.values();
  assert.equal(block.at, epoch);
  assert.equal(block.col, 717);
  assert.equal(block.row, 209);
  const result = summarizeRouteAir(plan, full(plan));
  assert.equal(result.aq, 80);
  assert.equal(result.pm25, 28);
  assert.equal(result.coverage, 1);
  assert.equal(result.categoryMs[1], 55000);
});

test('cell, time and kilometre crossings split by duration rather than nearest sample', () => {
  const end = 10810;
  const window = { ...activity(end, 1), startedAt: epoch + 10790_000, elapsedMs: 20000 };
  // 107.0 is the boundary between 106.8 and 107.2; cross it halfway along a short leg.
  const plan = routeAirPlan([fix(10790, 106.9997, 980), fix(end, 107.0003, 1020)], window);
  const blocks = [...plan.blocks.values()];
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].at, epoch);
  assert.equal(blocks[1].at, epoch + 10800_000);
  assert.notEqual(blocks[0].col, blocks[1].col);
  assert.ok(Math.abs(blocks[0].ms - 10000) < 0.01);
  const result = summarizeRouteAir(plan, [{ ...blocks[0], aq: 40, pm25: 10 }, { ...blocks[1], aq: 100, pm25: null }]);
  assert.equal(result.aq, 70);
  assert.equal(result.pm25, null);
  assert.equal(result.splits[0].aq, 40);
  assert.ok(Math.abs(result.pmCoverage - 0.5) < 1e-9);
});

test('long gaps and recorded section breaks do not count toward model coverage or split estimates', () => {
  const plan = routeAirPlan([
    fix(0, 106.80, 0), fix(12, 106.801, 100), fix(80, 106.81, 800, 1), fix(90, 106.812, 950, 1), fix(105, 106.814, 1100, 1),
  ], activity(105, 1));
  const result = summarizeRouteAir(plan, full(plan));
  assert.equal(result.aq, null);
  assert.equal(result.categoryMs, null);
  assert.equal(result.splits[0].aq, null);
  assert.equal(result.coverage, 37 / 105);
  assert.equal(summarizeRouteAir(plan, []).coverage, 0);
  assert.equal(summarizeRouteAir(routeAirPlan([], activity(60)), []).aq, null);
});

test('missing or unrequested model cells never appear as real readings', () => {
  const plan = routeAirPlan([fix(0, 106.9995, 0), fix(10, 107.0005, 100)], activity(10));
  const values = full(plan);
  assert.notEqual(cellKey(values[0]), cellKey(values[1]));
  assert.equal(summarizeRouteAir(plan, [values[0], { ...values[1], col: 0 }]).aq, null);
  assert.equal(summarizeRouteAir(plan, [{ ...values[0], aq: NaN }, values[1]]).aq, null);
});

test('the map fits a dateline crossing and requests only valid visible tile indices', () => {
  const points = [{ lat: -7, lon: 179.99 }, { lat: -7, lon: -179.99 }];
  const camera = fitMap(points, 320, 218);
  assert.ok(camera.zoom >= 10);
  for (const point of points) assert.ok(project(point, camera, 320, 218).x >= 0 && project(point, camera, 320, 218).x <= 320);
  const tiles = visibleTiles(camera, 320, 218);
  assert.ok(tiles.length < 10 && tiles.some(tile => tile.x === 0));
  assert.ok(tiles.every(tile => tile.x >= 0 && tile.x < 2 ** tile.z && tile.y >= 0 && tile.y < 2 ** tile.z));
  assert.equal(shiftMap(camera, 0, 1e9).y, 0);
  assert.ok(world({ lat: 90, lon: 180 }).y >= 0);
});

test('pinching preserves the point under moving fingers and tile indices stay integral', () => {
  const point = { lat: -6.18, lon: 106.83 };
  const width = 390, height = 600;
  const camera = shiftMap({ ...world(point), zoom: 12 }, 34, -50);
  const anchor = project(point, camera, width, height);
  const x = anchor.x - width / 2, y = anchor.y - height / 2;
  const zoomed = zoomMap(camera, 0.6, x, y, x + 11, y - 22);
  const next = project(point, zoomed, width, height);
  assert.ok(Math.abs(next.x - anchor.x - 11) < 1e-6 && Math.abs(next.y - anchor.y + 22) < 1e-6);
  assert.equal(zoomMap(zoomed, 100).zoom, 17);
  assert.equal(zoomMap(zoomed, -100).zoom, 1);
  assert.ok(scaledTiles(zoomed, width, height).every(tile => tile.z === 12 && Number.isInteger(tile.x) && Number.isInteger(tile.y) && tile.size > 256));
});

test('local route guidance measures against lines, never across a recording gap', () => {
  const points = [
    { lat: -6, lon: 106, segment: 0 }, { lat: -6, lon: 106.001, segment: 0 },
    { lat: -6, lon: 106.01, segment: 1 }, { lat: -6, lon: 106.011, segment: 1 },
  ];
  assert.equal(hasRouteLine(points), true);
  assert.ok(routeOffset(points, { lat: -6, lon: 106.005 }) > 400);
  assert.ok(routeOffset(points, { lat: -6, lon: 106.0005 }) < 1);
  assert.equal(routeOffset([points[0], points[2]], points[0]), null);
});

test('offline map requires licensed HTTPS and downloads a bounded pack without authorization', async () => {
  assert.equal(mapProvider('https://tile.openstreetmap.org/{z}/{x}/{y}.png', 'OSM', true), undefined);
  assert.equal(mapProvider('https://{x}.test/{z}/{x}/{y}.png', 'Test', true), undefined);
  assert.equal(mapProvider('https://maps.example/{z}/{x}/{y}.png?key=secret-fixture', 'Test', true), undefined);
  const provider = mapProvider('https://maps.example/{z}/{x}/{y}.png', 'Example map credit', true);
  assert.ok(provider?.offline);
  const points = [fix(0, 106.8, 0), fix(18, 106.801, 100)];
  const expected = routeTilePlan(points);
  const requests = [];
  const progress = [];
  const controller = new AbortController();
  const fakePng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+gm1sAAAAASUVORK5CYII=', 'base64');
  const downloaded = await fetchOfflineMap(provider, points, controller.signal, (n, max) => progress.push([n, max]),
    async (url, options) => {
      requests.push(url);
      assert.equal(options.credentials, 'omit');
      assert.equal(options.headers, undefined);
      return new Response(fakePng, { headers: { 'content-type': 'image/png' } });
    });
  assert.ok(expected.length > 1 && expected.length <= 48);
  assert.equal(new Set(requests).size, expected.length);
  assert.deepEqual(Object.keys(downloaded.tiles).sort(), expected.map(tileKey).sort());
  assert.equal(downloaded.attribution, 'Example map credit');
  assert.deepEqual(progress.at(-1), [expected.length, expected.length]);
  assert.match(downloaded.tiles[tileKey(expected[0])], /^data:image\/png;base64,/);
  await assert.rejects(fetchOfflineMap(provider, points, controller.signal, () => {},
    async () => new Response('html error', { headers: { 'content-type': 'image/png' } })), /supported format/);
  controller.abort();
  await assert.rejects(fetchOfflineMap(provider, points, controller.signal, () => {}, () => assert.fail('aborted download requested a tile')), /cancelled/);
  await assert.rejects(fetchOfflineMap({ ...provider, offline: false }, points, controller.signal, () => {}), /does not allow/);
});

test('clock rollback does not count the same model time twice', () => {
  const plan = routeAirPlan([fix(0, 106.8, 0), fix(15, 106.801, 100), fix(10, 106.801, 100, 1), fix(28, 106.802, 200, 1)], activity(28));
  assert.equal(plan.tracedMs, 28_000);
  assert.equal(summarizeRouteAir(plan, full(plan)).coverage, 1);
});
