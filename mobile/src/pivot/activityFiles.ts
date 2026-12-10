import { SaxesParser } from 'saxes';
import { fitTimestampToUnixMilliseconds, readFitMessages, readFitUnsignedField } from 'fit-file-parser/raw';
import { distanceBetween, noSignalMs } from './recordingModel.ts';
import type { Point, SavedActivity, SensorSample, Sport } from './recordingModel.ts';

export const maxActivityFileBytes = 2 * 1024 * 1024;
const pointLimit = 40_000;
const minimum = Date.UTC(2000, 0, 1);
type Format = NonNullable<SavedActivity['importFormat']>;
type Row = { at: number; section: number; lat?: number; lon?: number; altitude?: number; bpm?: number; cadence?: number; watts?: number };
export type ActivityFile = { activity: Omit<SavedActivity, 'id' | 'title'>; points: Point[]; sensors: SensorSample[]; identity: string; gaps: number };

const number = (value: unknown) => (typeof value === 'number' || (typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()))) &&
  Number.isFinite(Number(value)) ? Number(value) : undefined;
const range = (value: unknown, min: number, max: number) => {
  const n = number(value);
  return n !== undefined && n >= min && n <= max ? n : undefined;
};
const instant = (value: string) => {
  // Round trip through calendar fields to reject normalized invalid dates such as February 30.
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) return NaN;
  const day = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(+day) && day.toISOString().slice(0, 10) === value.slice(0, 10) ? Date.parse(value) : NaN;
};
const fail = (message: string): never => { throw new Error(message); };
const cardinal = (n: unknown, limit: number) => range(n, -limit, limit);

function xmlRows(text: string, format: 'gpx' | 'tcx') {
  const root = format === 'gpx' ? 'gpx' : 'TrainingCenterDatabase';
  const match = format === 'gpx' ? 'gpx/trk/trkseg/trkpt' : 'TrainingCenterDatabase/Activities/Activity/Lap/Track/Trackpoint';
  const track = match.slice(0, match.lastIndexOf('/'));
  const parser = new SaxesParser({ xmlns: true });
  const stack: string[] = [];
  const rows: Row[] = [];
  let section = 0, activities = 0, elements = 0, capture = false, content = '', row: Row | undefined;
  parser.on('doctype', () => fail('Archive cannot contain a document type or entity declarations.'));
  parser.on('error', () => fail('The activity XML is not valid.'));
  parser.on('opentag', tag => {
    stack.push(tag.local);
    if (++elements > 300_000 || stack.length > 32) fail('The activity XML is too complex.');
    const path = stack.join('/');
    if (stack.length === 1 && tag.local !== root) fail(`Not a ${format.toUpperCase()} activity file.`);
    if (path === 'gpx/trk' || path === 'TrainingCenterDatabase/Activities/Activity') {
      if (++activities > 1) fail('Choose a file containing one activity.');
    }
    if (path === track) section++;
    if (path === match) {
      if (rows.length >= pointLimit) fail('Too many activity samples for mobile import.');
      row = { at: NaN, section };
      if (format === 'gpx') {
        row.lat = cardinal(tag.attributes.lat?.value, 90);
        row.lon = cardinal(tag.attributes.lon?.value, 180);
      }
    }
    if (row && path.startsWith(`${match}/`)) { capture = true; content = ''; }
  });
  parser.on('text', text => { if (capture && content.length < 256) content += text.slice(0, 257 - content.length); });
  parser.on('closetag', tag => {
    const relative = stack.join('/').slice(match.length + 1);
    if (row && capture && content.length <= 256) {
      if (relative === 'time' || relative === 'Time') row.at = instant(content.trim());
      if (relative === 'Position/LatitudeDegrees') row.lat = cardinal(content, 90);
      if (relative === 'Position/LongitudeDegrees') row.lon = cardinal(content, 180);
      if (relative === 'ele' || relative === 'AltitudeMeters') row.altitude = range(content, -500, 10000);
      if (relative === 'HeartRateBpm/Value' || relative === 'extensions/TrackPointExtension/hr') row.bpm = range(content, 25, 250);
      if (relative === 'Cadence' || relative === 'extensions/TrackPointExtension/cad') row.cadence = range(content, 0, 300);
      if (relative === 'Extensions/TPX/Watts') row.watts = range(content, 0, 3000);
    }
    if (row && tag.local === (format === 'gpx' ? 'trkpt' : 'Trackpoint') && stack.join('/') === match) {
      rows.push(row); row = undefined;
    }
    stack.pop(); capture = false; content = '';
  });
  parser.write(text).close();
  return rows;
}

function fitRows(bytes: Uint8Array) {
  let messages;
  try { messages = readFitMessages(bytes, { messageNumbers: [0, 18, 20, 21], maxInputBytes: maxActivityFileBytes }).messages; }
  catch { return fail('The FIT file is damaged, incomplete or unsupported.'); }
  const meta = messages.find(message => message.globalMessageNumber === 0);
  const uint = (message: (typeof messages)[number], field: number, type: number, size: 1 | 2 | 4) => {
    try { return readFitUnsignedField(message.fields.find(f => f.fieldNumber === field), type, size, message.littleEndian); }
    catch { return undefined; }
  };
  if (!meta || uint(meta, 0, 0, 1) !== 4 || messages.filter(message => message.globalMessageNumber === 18).length !== 1) {
    return fail('Choose a FIT activity file with one recorded session.');
  }
  const rows: Row[] = [];
  let section = 1, stopped = false;
  for (const m of messages) {
    if (m.globalMessageNumber === 21 && uint(m, 0, 0, 1) === 0) {
      const eventType = uint(m, 1, 0, 1);
      if (eventType === 0) { if (stopped) section++; stopped = false; }
      else if (eventType === 1 || eventType === 4 || eventType === 8 || eventType === 9) stopped = true;
    }
    if (m.globalMessageNumber !== 20 || stopped) continue;
    if (rows.length >= pointLimit) return fail('Too many activity samples for mobile import.');
    const angle = (field: number) => {
      const f = m.fields.find(item => item.fieldNumber === field && item.size === 4 && (item.baseType & 31) === 5);
      if (!f) return;
      const n = new DataView(f.bytes.buffer, f.bytes.byteOffset, f.bytes.byteLength).getInt32(0, m.littleEndian);
      return n === 0x7fffffff ? undefined : n * 180 / 2 ** 31;
    };
    const stamp = m.timestamp ?? m.compressedTimestamp;
    rows.push({ at: stamp === undefined ? NaN : fitTimestampToUnixMilliseconds(stamp), section,
      lat: cardinal(angle(0), 90), lon: cardinal(angle(1), 180),
      altitude: range(((uint(m, 78, 6, 4) ?? uint(m, 2, 4, 2) ?? NaN) / 5) - 500, -500, 10000),
      bpm: range(uint(m, 3, 2, 1), 25, 250), cadence: range(uint(m, 4, 2, 1), 0, 300), watts: range(uint(m, 7, 4, 2), 0, 3000) });
  }
  return rows;
}

const hasPosition = (row: Row): row is Row & { lat: number; lon: number } => row.lat != null && row.lon != null;
export function readActivityFile(name: string, bytes: Uint8Array, sport: Sport, now = Date.now()): ActivityFile {
  if (!bytes.length || bytes.length > maxActivityFileBytes) return fail('Select a file no larger than 2 MiB.');
  const format = name.split('.').at(-1)?.toLowerCase();
  if (format !== 'gpx' && format !== 'tcx' && format !== 'fit') return fail('Choose a GPX, TCX or FIT activity file.');
  let text: string | undefined;
  if (format !== 'fit') {
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { return fail('Choose a UTF-8 XML activity file.'); }
  }
  const rows = format === 'fit' ? fitRows(bytes) : xmlRows(text!, format);
  const points: Point[] = [], sensors: SensorSample[] = [], splits: SavedActivity['splits'] = [];
  const identity: unknown[] = [];
  let startedAt: number | undefined, endedAt = 0, metres = 0, movingMs = 0, activeMs = 0, section = 0, gaps = 0, dropped = 0;
  let prev: Row | undefined;
  for (const row of rows) {
    if (!Number.isFinite(row.at) || row.at < minimum || row.at > now || (prev && row.at <= prev.at)) {
      dropped++; prev = undefined; section++; continue;
    }
    if (startedAt !== undefined && row.at <= endedAt) { dropped++; prev = undefined; section++; continue; }
    const dt = prev ? row.at - prev.at : 0;
    const connected = prev && row.section === prev.section && dt <= noSignalMs && dt > 0;
    if (connected) activeMs += dt;
    if (startedAt !== undefined && !connected) { section++; gaps++; }
    if (hasPosition(row)) {
      const last = points.at(-1);
      if (last && prev && connected && hasPosition(prev)) {
        const leg = distanceBetween(last, row);
        // Keep the fix but begin a separate section rather than adding a suspected jump.
        if (leg * 1000 > (sport === 'Cycling' ? 40 : 18) * dt) { section++; gaps++; }
        else if (leg >= 3) {
          for (let mark = (splits.length + 1) * 1000; metres + leg >= mark; mark += 1000) {
            const fraction = (mark - metres) / leg;
            splits.push({ metres: mark, activeMs: activeMs - dt + dt * fraction, movingMs: movingMs + dt * fraction });
          }
          metres += leg; movingMs += dt;
        }
      } else if (last && last.segment === section) { section++; gaps++; }
      points.push({ at: row.at, lat: row.lat, lon: row.lon, accuracy: null, altitude: row.altitude, segment: section, metres, movingMs });
    }
    const { at, bpm, cadence, watts } = row;
    if (bpm != null || cadence != null || watts != null) sensors.push({ at, bpm, cadence, watts });
    if (hasPosition(row) || bpm != null || cadence != null || watts != null) {
      identity.push([at, row.lat?.toFixed(5) ?? null, row.lon?.toFixed(5) ?? null]);
    }
    startedAt ??= row.at; endedAt = row.at; prev = row;
  }
  if (startedAt == null || endedAt <= startedAt || endedAt - startedAt > 7 * 86400000 || (points.length < 2 && !sensors.length)) {
    return fail('This file needs chronological, timestamped GPS or sensor samples from one activity.');
  }
  return { activity: { sport, source: 'imported', importFormat: format, startedAt, endedAt,
    elapsedMs: endedAt - startedAt, activeMs, movingMs, metres, gaps, laps: [], splits },
  points, sensors, identity: JSON.stringify(identity), gaps: gaps + dropped };
}

const xml = (value: string) => value.replace(/[&<>"'\x00-\x08\x0b\x0c\x0e-\x1f]/g,
  char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char] ?? '');
export function exportGpx(title: string, points: readonly Point[]) {
  if (points.length < 2) return fail('This activity does not have a GPS trace to export.');
  const parts = ['<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="1.1" creator="AERIVA" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${xml(title)}</name>`];
  let segment: number | undefined;
  for (const fix of points) {
    if (segment !== fix.segment) { parts.push(segment == null ? '<trkseg>' : '</trkseg><trkseg>'); segment = fix.segment; }
    parts.push(`<trkpt lat="${fix.lat}" lon="${fix.lon}">${fix.altitude != null ? `<ele>${fix.altitude}</ele>` : ''}<time>${new Date(fix.at).toISOString()}</time></trkpt>`);
  }
  parts.push('</trkseg></trk></gpx>');
  return parts.join('\n');
}
