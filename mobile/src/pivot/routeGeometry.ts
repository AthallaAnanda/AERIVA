export type Coordinate = { lat: number; lon: number };
export type RoutePoint = Coordinate & { segment: number };
export type LocalRoute = { id: string; title: string; sport: string; metres: number; points: RoutePoint[] };
export const wrapLon = (lon: number) => ((lon + 180) % 360 + 360) % 360 - 180;
export const mercatorLat = 85.05112878;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function world(point: Coordinate) {
  const sine = Math.sin(clamp(point.lat, -mercatorLat, mercatorLat) * Math.PI / 180);
  return { x: (wrapLon(point.lon) + 180) / 360, y: clamp(0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI), 0, 1) };
}

const worldDelta = (x: number, reference: number) => x - reference - Math.round(x - reference);
export function fitMap(points: readonly Coordinate[], width: number, height: number) {
  if (!points.length) return null;
  const origin = world(points[0]);
  let west = 0, east = 0, north = origin.y, south = origin.y;
  for (const point of points) {
    const { x, y } = world(point);
    const dx = worldDelta(x, origin.x);
    west = Math.min(west, dx); east = Math.max(east, dx);
    north = Math.min(north, y); south = Math.max(south, y);
  }
  const factor = Math.min(Math.max(1, width - 48) / Math.max(1e-9, east - west),
    Math.max(1, height - 48) / Math.max(1e-9, south - north));
  return { x: origin.x + (west + east) / 2, y: (north + south) / 2,
    zoom: east === west && north === south ? 14 : clamp(Math.floor(Math.log2(factor / 256)), 1, 17) };
}

export type Camera = NonNullable<ReturnType<typeof fitMap>>;
export function shiftMap(camera: Camera, dx: number, dy: number): Camera {
  const size = 256 * 2 ** camera.zoom;
  return { ...camera, x: camera.x - dx / size, y: clamp(camera.y - dy / size, 0, 1) };
}

export function zoomMap(camera: Camera, delta: number, x = 0, y = 0, toX = x, toY = y): Camera {
  const zoom = clamp(camera.zoom + delta, 1, 17);
  const size = 256 * 2 ** camera.zoom;
  const next = 256 * 2 ** zoom;
  return { zoom, x: camera.x + x / size - toX / next, y: clamp(camera.y + y / size - toY / next, 0, 1) };
}

export function scaledTiles(camera: Camera, width: number, height: number, maxZoom = 17) {
  const z = Math.min(maxZoom, Math.floor(camera.zoom));
  const scale = 2 ** (camera.zoom - z);
  return visibleTiles({ ...camera, zoom: z }, width / scale, height / scale)
    .map(tile => ({ ...tile, left: tile.left * scale, top: tile.top * scale, size: 256 * scale }));
}

export function project(point: Coordinate, camera: Camera, width: number, height: number) {
  const p = world(point), size = 256 * 2 ** camera.zoom;
  return { x: width / 2 + worldDelta(p.x, camera.x) * size, y: height / 2 + (p.y - camera.y) * size };
}

export function visibleTiles(camera: Camera, width: number, height: number) {
  const count = 2 ** camera.zoom;
  const left = camera.x * count - width / 512, top = camera.y * count - height / 512;
  const result = [];
  for (let y = Math.max(0, Math.floor(top)); y < Math.min(count, Math.ceil(top + height / 256)); y++) {
    for (let x = Math.floor(left); x < Math.ceil(left + width / 256); x++) {
      result.push({ key: `${camera.zoom}/${x}/${y}`, z: camera.zoom, x: ((x % count) + count) % count, y,
        left: (x - left) * 256, top: (y - top) * 256 });
    }
  }
  return result;
}

export function hasRouteLine(points: readonly RoutePoint[]) {
  return points.some((point, index) => index > 0 && points[index - 1].segment === point.segment &&
    (points[index - 1].lat !== point.lat || points[index - 1].lon !== point.lon));
}

export function routeOffset(points: readonly RoutePoint[], position: Coordinate) {
  const lonScale = Math.cos(position.lat * Math.PI / 180) * 111_195;
  const xy = (p: Coordinate) => [wrapLon(p.lon - position.lon) * lonScale, (p.lat - position.lat) * 111_195] as const;
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    if (points[i - 1].segment !== points[i].segment) continue;
    const [x, y] = xy(points[i - 1]), [right, bottom] = xy(points[i]);
    const dx = right - x, dy = bottom - y;
    if (Math.abs(dx) > 100_000) continue; // Never infer a shortcut across wrapped longitudes.
    const length = dx * dx + dy * dy;
    if (!length) continue;
    const u = clamp(-(x * dx + y * dy) / length, 0, 1);
    best = Math.min(best, Math.hypot(x + u * dx, y + u * dy));
  }
  return Number.isFinite(best) ? best : null;
}
