import assert from 'node:assert/strict';
import test from 'node:test';
import { FitBaseType, FitEncoder } from 'fit-file-parser/encoder';
import { exportGpx, maxActivityFileBytes, readActivityFile } from '../src/pivot/activityFiles.ts';
import { projectCard } from '../src/pivot/communityCard.ts';
import { intervalProgress, intervalSettings, personalBests, sensorOverview, weeklyProgress, weekWindow } from '../src/pivot/training.ts';
import { readHeartRate } from '../src/pivot/heartRate.ts';

const now = Date.UTC(2026, 11, 10, 10);
const at = now - 3_600_000;
const stamp = time => new Date(at + time * 1000).toISOString();
const xml = text => new TextEncoder().encode(text);
const point = (seconds, lon) => `<trkpt lat="-6.2" lon="${lon}"><time>${stamp(seconds)}</time></trkpt>`;
const gpx = `<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="fixture"><trk><name>fixture</name>
  <trkseg>${point(0, 106.8)}${point(12, 106.8004)}</trkseg>
  <trkseg>${point(300, 106.85)}${point(312, 106.8504)}</trkseg></trk></gpx>`;

test('GPX round trip keeps raw track sections but does not sum distance across a gap', () => {
  const read = readActivityFile('walk.gpx', xml(gpx), 'Brisk walking', now);
  assert.equal(read.activity.source, 'imported');
  assert.equal(read.activity.elapsedMs, 312_000);
  assert.equal(read.activity.activeMs, 24000);
  assert.equal(read.activity.gaps, 1);
  assert.ok(read.activity.metres >= 80 && read.activity.metres < 95);
  assert.notEqual(read.points[1].segment, read.points[2].segment);
  const archive = exportGpx(`<morning & run>`, read.points);
  assert.match(archive, /&lt;morning &amp; run&gt;/);
  assert.equal(readActivityFile('roundtrip.gpx', xml(archive), 'Brisk walking', now).identity, read.identity);
});

test('TCX imports sensor samples without inventing a route, and zero power is different from missing', () => {
  const tcx = `<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
    <Activities><Activity Sport="Biking"><Lap StartTime="${stamp(0)}"><Track>
    <Trackpoint><Time>${stamp(0)}</Time><HeartRateBpm><Value>120</Value></HeartRateBpm><Cadence>90</Cadence>
    <Extensions><TPX xmlns="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Watts>0</Watts></TPX></Extensions></Trackpoint>
    <Trackpoint><Time>${stamp(10)}</Time><HeartRateBpm><Value>140</Value></HeartRateBpm></Trackpoint>
    </Track></Lap></Activity></Activities></TrainingCenterDatabase>`;
  const file = readActivityFile('bicycle.tcx', xml(tcx), 'Indoor cycling', now);
  assert.equal(file.points.length, 0);
  assert.equal(file.activity.metres, 0);
  assert.equal(file.sensors.length, 2);
  assert.deepEqual(sensorOverview(file.sensors), [
    { key: 'bpm', count: 2, mean: 130, peak: 140 },
    { key: 'cadence', count: 1, mean: 90, peak: 90 },
    { key: 'watts', count: 1, mean: 0, peak: 0 },
  ]);
});

test('a CRC-valid FIT activity reads GPS, pause events and sensor values; damaged CRC fails', () => {
  const e = new FitEncoder();
  const f = (number, size, baseType, value) => ({ number, size, baseType, value });
  const u8 = (number, value) => f(number, 1, FitBaseType.Uint8, value);
  const en = (number, value) => f(number, 1, FitBaseType.Enum, value);
  const ts = seconds => f(253, 4, FitBaseType.Uint32, FitEncoder.toFitTimestamp(new Date(at + seconds * 1000)));
  const p = (number, degrees) => f(number, 4, FitBaseType.Sint32, Math.round(degrees * 2 ** 31 / 180));
  e.writeMessage(0, [en(0, 4)]);
  e.writeMessage(20, [ts(0), p(0, -6.2), p(1, 106.8), u8(3, 125)]);
  e.writeMessage(20, [ts(12), p(0, -6.2), p(1, 106.8004), u8(3, 136)]);
  e.writeMessage(21, [ts(13), en(0, 0), en(1, 4)]);
  e.writeMessage(20, [ts(15), p(0, -6.2), p(1, 106.81), u8(3, 142)]);
  e.writeMessage(21, [ts(30), en(0, 0), en(1, 0)]);
  e.writeMessage(20, [ts(30), p(0, -6.2), p(1, 106.811), u8(3, 139)]);
  e.writeMessage(18, [en(5, 2), ts(31)]);
  const file = e.close();
  const parsed = readActivityFile('device.fit', file, 'Cycling', now);
  assert.equal(parsed.points.length, 3);
  assert.deepEqual(parsed.sensors.map(sample => sample.bpm), [125, 136, 139]);
  assert.equal(parsed.activity.gaps, 1);
  assert.ok(parsed.activity.metres >= 40 && parsed.activity.metres < 50);
  file[file.length - 1] ^= 1;
  assert.throws(() => readActivityFile('corrupt.fit', file, 'Cycling', now), /damaged/);
});

test('untrusted input bounds, multiple activities and untimed files fail closed', () => {
  assert.throws(() => readActivityFile('huge.gpx', new Uint8Array(maxActivityFileBytes + 1), 'Cycling', now), /2 MiB/);
  assert.throws(() => readActivityFile('broken.tcx', xml('<gpx/>'), 'Cycling', now), /Not a TCX/);
  assert.throws(() => readActivityFile('entities.gpx', xml(`<!DOCTYPE gpx [<!ENTITY x SYSTEM "file:///etc/hosts">]>${gpx}`), 'Cycling', now), /document type/);
  assert.throws(() => readActivityFile('two.gpx', xml(gpx.replace('</gpx>', '<trk/></gpx>')), 'Cycling', now), /one activity/);
  assert.throws(() => readActivityFile('timeless.gpx', xml(gpx.replace(/<time>[^<]+<\/time>/g, '')), 'Cycling', now), /timestamped/);
});

const activity = { id: 'abc', title: 'Private name', source: 'gps', sport: 'Cycling', startedAt: at, endedAt: at + 60000,
  elapsedMs: 60_000, activeMs: 60_000, movingMs: 60_000, metres: 1038, gaps: 0, laps: [], splits: [{ metres: 1000, movingMs: 58_000 }],
  checkIn: { rating: 'Private', tags: [] }, area: 'Exact home area' };

test('weekly WIB goals deduplicate, ignore legacy records and recompute after deletion', () => {
  const { start, end } = weekWindow(now);
  assert.equal(new Date(start).toISOString(), '2026-12-06T17:00:00.000Z');
  assert.equal(end - start, 7 * 86400000);
  const goal = { sport: 'Cycling', metric: 'distance', target: 10 };
  assert.equal(weeklyProgress([activity, activity, { ...activity, id: 'outside', startedAt: start - 1 }], goal, now), 1.038);
  assert.equal(weeklyProgress([], goal, now), 0);
  assert.equal(weeklyProgress([{ ...activity, source: 'manual' }], goal, now), 0);
  assert.equal(personalBests([activity, { ...activity, source: 'imported', metres: 5000 }], 'Cycling').longest.id, activity.id);
  assert.equal(personalBests([{ ...activity, gaps: 1 }], 'Cycling').fastest, undefined);
});

test('intervals follow active time and finish without adding a final rest', () => {
  const config = intervalSettings('60', '30', '2');
  assert.deepEqual(intervalProgress(config, 60_000), { round: 1, work: false, remainingMs: 30_000 });
  assert.deepEqual(intervalProgress(config, 90_000), { round: 2, work: true, remainingMs: 60_000 });
  assert.equal(intervalProgress(config, 150_000), null);
  assert.equal(intervalSettings('0', '30', '5'), null);
});

test('card projection excludes all exact metadata and does not send manual or imported activities', () => {
  assert.deepEqual(projectCard(activity, 'sun'), { audience: 'approved-followers', sport: 'Cycling', distance100m: 10, minutes: 1, theme: 'sun' });
  assert.equal(projectCard({ ...activity, source: 'manual' }, 'sun'), null);
  assert.equal(projectCard({ ...activity, source: 'imported' }, 'sun'), null);
});

test('Bluetooth Heart Rate Measurement decodes 8/16-bit BPM and does not invent skin contact', () => {
  const enc = (...bytes) => Buffer.from(bytes).toString('base64');
  assert.equal(readHeartRate(enc(0, 142)), 142);
  assert.equal(readHeartRate(enc(7, 180, 0)), 180);
  assert.equal(readHeartRate(enc(4, 140)), null);
  assert.equal(readHeartRate(enc(1, 140)), null);
  assert.equal(readHeartRate(enc(1, 154, 1)), null);
  assert.equal(readHeartRate('bad!'), null);
});
