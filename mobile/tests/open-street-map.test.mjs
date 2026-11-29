import { test } from 'node:test';
import assert from 'node:assert/strict';
import { osmMapUrl, osmPlaceUrl } from '../src/openStreetMap.ts';

test('generates an OpenStreetMap marker only for valid coordinates', () => {
  const map = new URL(osmMapUrl(-6.9175, 107.6191));
  assert.equal(map.hostname, 'www.openstreetmap.org');
  assert.equal(map.searchParams.get('marker'), '-6.9175,107.6191');
  assert.match(osmPlaceUrl(-6.9175, 107.6191), /#map=16\//);
  for (const pair of [[null, 1], [-91, 1], [0, 181], [NaN, 1], ['-6', 107]]) {
    assert.equal(osmMapUrl(...pair), null);
    assert.equal(osmPlaceUrl(...pair), null);
  }
});
