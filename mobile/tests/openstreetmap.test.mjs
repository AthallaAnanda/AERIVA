import assert from 'node:assert/strict';
import test from 'node:test';
import { PbfWriter } from 'pbf';
import { parseOpenFreeMap, readVectorTemplate, readVectorTile, vectorViewport } from '../src/pivot/openFreeMap.ts';
import { project, world } from '../src/pivot/routeGeometry.ts';

const template = 'https://tiles.openfreemap.org/planet/snapshot/{z}/{x}/{y}.pbf';

test('the map catalog cannot redirect tile reads to a different origin or send credentials', async () => {
  const signal = new AbortController().signal;
  await assert.rejects(readVectorTemplate(signal, async () => Response.json({ tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.pbf'] })),
    /Unsupported map catalog/);
  assert.equal(await readVectorTemplate(signal, async (url, init) => {
    assert.equal(url, 'https://tiles.openfreemap.org/planet');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    return Response.json({ tiles: [template] });
  }), template);
  await assert.rejects(readVectorTile(template, { z: 15, x: 0, y: 0 }, signal), /Invalid tile/);
});

test('a fetched tile uses XYZ only and decodes a road from actual vector geometry', async () => {
  const writer = new PbfWriter();
  writer.writeMessage(3, (_, layer) => {
    layer.writeStringField(1, 'transportation');
    layer.writeMessage(2, (_, feature) => {
      feature.writeVarintField(3, 2); // LineString
      feature.writePackedVarint(4, [9, 32, 32, 10, 160, 0]); // MoveTo (16,16), LineTo (+80,0)
    }, null);
    layer.writeVarintField(5, 256);
    layer.writeVarintField(15, 2);
  }, null);
  const geometry = writer.finish();
  const signal = new AbortController().signal;
  const drawing = await readVectorTile(template, { z: 14, x: 13052, y: 8487 }, signal, async (url, init) => {
    assert.equal(url, 'https://tiles.openfreemap.org/planet/snapshot/14/13052/8487.pbf');
    assert.deepEqual(Object.keys(init).sort(), ['credentials', 'redirect', 'signal']);
    return new Response(geometry);
  });
  assert.equal(drawing.shapes.road, 'M16 16L96 16');
  assert.throws(() => parseOpenFreeMap(new Uint8Array(1025 * 1024)), /size/);
});

test('overzoom scales the supported OSM source tile without shifting the GPS overlay', () => {
  const location = { lat: -6.2447, lon: 106.8 };
  const camera = { ...world(location), zoom: 16 };
  const viewport = vectorViewport(camera, 390, 780);
  const parent = viewport.find(tile => tile.x === Math.floor(camera.x * 2 ** 14) && tile.y === Math.floor(camera.y * 2 ** 14));
  assert.ok(parent && parent.z === 14 && parent.size === 1024);
  const [x, y] = ['x', 'y'].map(axis => (camera[axis] * 2 ** 14 - parent[axis]) * parent.size);
  const pin = project(location, camera, 390, 780);
  assert.ok(Math.abs(parent.left + x - pin.x) < 1e-6);
  assert.ok(Math.abs(parent.top + y - pin.y) < 1e-6);
});
