import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { visibleTiles } from './routeGeometry.ts';
import type { Camera } from './routeGeometry.ts';
import type { Tile } from './routeTiles.ts';

const origin = 'https://tiles.openfreemap.org';
const maxBytes = 1024 * 1024;
const maxVerticesPerLayer = 12_000;
const allowedTemplate = /^https:\/\/tiles\.openfreemap\.org\/planet\/[a-zA-Z0-9_-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/;
const layers = [
  ['landuse', 'park'], ['landcover', 'park'], ['park', 'park'], ['water', 'water'],
  ['waterway', 'stream'], ['building', 'building'], ['transportation', 'road'],
] as const;
type Paint = typeof layers[number][1] | 'path' | 'arterial';
export type MapShapes = Partial<Record<Paint, string>>;
export type VectorTileDrawing = { shapes: MapShapes; names: { name: string; x: number; y: number }[] };
type Fetch = typeof fetch;

export function vectorViewport(camera: Camera, width: number, height: number) {
  const z = Math.min(14, camera.zoom);
  const scale = 2 ** (camera.zoom - z);
  return visibleTiles({ ...camera, zoom: z }, width / scale, height / scale)
    .map(tile => ({ ...tile, left: tile.left * scale, top: tile.top * scale, size: 256 * scale }));
}

export function parseOpenFreeMap(bytes: Uint8Array): VectorTileDrawing {
  if (!bytes.length || bytes.length > maxBytes) throw new Error('Unsupported vector tile size.');
  const tile = new VectorTile(new PbfReader(bytes));
  const drawings: MapShapes = {};
  for (const [layerName, paint] of layers) {
    const layer = tile.layers[layerName];
    if (!layer || !(layer.extent > 0)) continue;
    const scale = 256 / layer.extent;
    let remaining = paint === 'building' ? 5_000 : maxVerticesPerLayer;
    for (let index = 0; index < layer.length && remaining > 0; index++) {
      const feature = layer.feature(index);
      const line = paint === 'road' || paint === 'stream';
      if (feature.type !== (line ? 2 : 3)) continue;
      const kind = feature.properties.class;
      if (layerName === 'landuse' && !['grass', 'recreation_ground', 'cemetery', 'allotments', 'forest'].includes(String(kind))) continue;
      const style = paint !== 'road' ? paint : kind === 'path' || kind === 'track' ? 'path'
        : ['motorway', 'trunk', 'primary', 'secondary'].includes(String(kind)) ? 'arterial' : 'road';
      for (const ring of feature.loadGeometry()) {
        if (ring.length < (line ? 2 : 3) || ring.length > remaining) continue;
        remaining -= ring.length;
        const coordinates = ring.map(({ x, y }) => `${Math.round(x * scale * 10) / 10} ${Math.round(y * scale * 10) / 10}`);
        drawings[style] = (drawings[style] ?? '') + `M${coordinates.join('L')}${line ? '' : 'Z'}`;
      }
    }
  }
  const names: VectorTileDrawing['names'] = [];
  for (const layerName of ['place', 'poi']) {
    const layer = tile.layers[layerName];
    if (!layer || !(layer.extent > 0)) continue;
    for (let index = 0; index < layer.length && names.length < 8; index++) {
      const feature = layer.feature(index);
      const { class: kind, name } = feature.properties;
      if (feature.type !== 1 || typeof name !== 'string' || !name.trim() || name.length > 32) continue;
      if (layerName === 'poi' && !['stadium', 'park', 'college', 'university', 'railway', 'hospital'].includes(String(kind))) continue;
      const point = feature.loadGeometry()[0]?.[0];
      if (!point) continue;
      const x = point.x / layer.extent * 256, y = point.y / layer.extent * 256;
      if (x < 20 || x > 236 || y < 14 || y > 242 || names.some(other => Math.hypot(x - other.x, y - other.y) < 38)) continue;
      names.push({ name, x, y });
    }
  }
  return { shapes: drawings, names };
}

export async function readVectorTemplate(signal: AbortSignal, request: Fetch = fetch) {
  const response = await request(`${origin}/planet`, { signal, credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw new Error('OpenStreetMap catalog unavailable.');
  const catalog: unknown = await response.json();
  const tiles = catalog && typeof catalog === 'object' && 'tiles' in catalog ? catalog.tiles : undefined;
  const template: unknown = Array.isArray(tiles) ? tiles[0] : undefined;
  if (typeof template !== 'string' || !allowedTemplate.test(template)) throw new Error('Unsupported map catalog.');
  return template;
}

export async function readVectorTile(template: string, tile: Tile, signal: AbortSignal, request: Fetch = fetch) {
  if (!allowedTemplate.test(template) || !Number.isInteger(tile.z) || tile.z < 0 || tile.z > 14 ||
      ![tile.x, tile.y].every(value => Number.isInteger(value) && value >= 0 && value < 2 ** tile.z)) throw new Error('Invalid tile.');
  const url = template.replace('{z}', String(tile.z)).replace('{x}', String(tile.x)).replace('{y}', String(tile.y));
  const response = await request(url, { signal, credentials: 'omit', redirect: 'error' });
  if (!response.ok || Number(response.headers.get('content-length')) > maxBytes) throw new Error('OpenStreetMap tile unavailable.');
  return parseOpenFreeMap(new Uint8Array(await response.arrayBuffer()));
}
