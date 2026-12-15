import { fitMap, visibleTiles } from './routeGeometry.ts';
import type { Coordinate } from './routeGeometry.ts';

export type MapProvider = { template: string; attribution: string; offline: boolean };
export type OfflineMap = { attribution: string; tiles: Record<string, string> };
export type Tile = { z: number; x: number; y: number };
export const maxOfflineTiles = 48;
const maxTileBytes = 250 * 1024;
const maxMapBytes = 4 * 1024 * 1024;

export function mapProvider(template?: string, attribution?: string, offline = false): MapProvider | undefined {
  if (!template?.trim() || !attribution?.trim() || attribution.length > 200 || template.length > 500) return;
  try {
    const source = new URL(template);
    const tokens = ['{z}', '{x}', '{y}'];
    const path = decodeURIComponent(source.pathname);
    if (source.protocol !== 'https:' || source.search || source.hash || source.username || source.password ||
        /[{}%]/.test(source.host) || /(^|\.)openstreetmap\.org$/i.test(source.hostname) ||
        !tokens.every(token => template.includes(token) && path.includes(token) && path.indexOf(token) === path.lastIndexOf(token))) return;
    return { template, attribution: attribution.trim(), offline };
  } catch { /* Basemap is optional. */ }
}

export const configuredMap = mapProvider(process.env.EXPO_PUBLIC_MAP_TILE_URL?.trim(),
  process.env.EXPO_PUBLIC_MAP_ATTRIBUTION?.trim(), process.env.EXPO_PUBLIC_MAP_OFFLINE_LICENSED === '1');
export const tileKey = ({ z, x, y }: Tile) => `${z}/${x}/${y}`;
export const tileUrl = (provider: MapProvider, tile: Tile) => provider.template.replace('{z}', `${tile.z}`).replace('{x}', `${tile.x}`).replace('{y}', `${tile.y}`);

export function routeTilePlan(points: readonly Coordinate[]) {
  const fit = fitMap(points, 400, 260);
  if (!fit) return [];
  const set = new Map<string, Tile>();
  for (let zoom = Math.max(1, fit.zoom - 1); zoom <= Math.min(17, fit.zoom + 1); zoom++) {
    const scale = 2 ** (zoom - fit.zoom);
    for (const { x, y, z } of visibleTiles({ ...fit, zoom }, Math.max(400, 400 * scale) + 120, Math.max(260, 260 * scale) + 96)) {
      const tile = { x, y, z };
      set.set(tileKey(tile), tile);
    }
    if (set.size > maxOfflineTiles) break;
  }
  return set.size <= maxOfflineTiles ? [...set.values()] : [];
}

function imageMime(bytes: Uint8Array, mime: string) {
  if (mime === 'image/png' && bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => n === bytes[i])) return mime;
  if (mime === 'image/jpeg' && bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return mime;
  if (mime === 'image/webp' && bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
      String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') return mime;
}

export async function fetchOfflineMap(provider: MapProvider, points: readonly Coordinate[], signal: AbortSignal,
  onProgress: (done: number, total: number) => void, fetchTile = fetch): Promise<OfflineMap> {
  if (!provider.offline) throw new Error('This map provider does not allow offline maps.');
  const plan = routeTilePlan(points);
  if (!plan.length) throw new Error('This route does not fit the offline tile limit.');
  let total = 0, done = 0;
  const tiles: OfflineMap['tiles'] = {};
  onProgress(0, plan.length);
  const next = async (worker: number) => {
    for (let index = worker; index < plan.length; index += 3) {
      if (signal.aborted) throw new Error('Download cancelled.');
      const tile = plan[index];
      const response = await fetchTile(tileUrl(provider, tile), { signal, credentials: 'omit', redirect: 'error' });
      if (!response.ok || Number(response.headers.get('content-length')) > maxTileBytes) throw new Error('A map tile could not be loaded.');
      const image = new Uint8Array(await response.arrayBuffer());
      total += image.length;
      const mime = imageMime(image, response.headers.get('content-type')?.split(';')[0].trim() ?? '');
      if (!mime || image.length > maxTileBytes || total > maxMapBytes) throw new Error('Offline map exceeds the supported format or size.');
      let binary = '';
      for (let offset = 0; offset < image.length; offset += 8192) binary += String.fromCharCode(...image.subarray(offset, offset + 8192));
      tiles[tileKey(tile)] = `data:${mime};base64,${btoa(binary)}`;
      onProgress(++done, plan.length);
    }
  };
  await Promise.all([0, 1, 2].map(next));
  if (signal.aborted) throw new Error('Download cancelled.');
  return { attribution: provider.attribution, tiles };
}
