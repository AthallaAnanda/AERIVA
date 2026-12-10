import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { exportGpx, maxActivityFileBytes } from './activityFiles';
import { newActivityId } from './recorder';
import type { SavedActivity, Point, SensorSample } from './recordingModel';

export async function pickActivityFile() {
  const selection = await getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
  if (selection.canceled) return null;
  const asset = selection.assets[0], file = new File(asset.uri);
  try {
    if ((asset.size ?? file.size) > maxActivityFileBytes) throw new Error('Select a file no larger than 2 MiB.');
    const handle = file.open();
    try { return { name: asset.name, bytes: await handle.readBytes(maxActivityFileBytes + 1) }; }
    finally { handle.close(); }
  } finally {
    if (file.uri.startsWith(`${Paths.cache.uri.replace(/\/$/, '')}/`)) {
      try { file.delete(); } catch { /* Never delete the original document. */ }
    }
  }
}

export async function exportActivityFile(format: 'gpx' | 'json', activity: SavedActivity,
  points: Point[], sensors: SensorSample[], stillOpen: () => boolean) {
  if (!await isAvailableAsync()) throw new Error('This device cannot share activity files.');
  if (!stillOpen()) return;
  const data = format === 'gpx' ? exportGpx(activity.title, points)
    : JSON.stringify({ schema: 'aeriva.private.activity.v1', activity, points, sensors });
  const file = new File(Paths.cache, `AERIVA-${newActivityId()}.${format}`);
  try {
    file.create();
    await file.write(data);
    if (stillOpen()) await shareAsync(file.uri, { mimeType: format === 'gpx' ? 'application/gpx+xml' : 'application/json',
      UTI: format === 'gpx' ? 'com.topografix.gpx' : 'public.json', dialogTitle: 'Export private activity' });
  } finally { try { file.delete(); } catch { /* OS cache cleanup remains available if the file is locked. */ } }
}

export async function shareSummaryCard(svg: string, stillOpen: () => boolean) {
  if (!await isAvailableAsync()) throw new Error('This device cannot share summary cards.');
  if (!stillOpen()) return;
  const file = new File(Paths.cache, `AERIVA-summary-${newActivityId()}.svg`);
  try {
    file.create();
    await file.write(svg);
    if (stillOpen()) await shareAsync(file.uri, { mimeType: 'image/svg+xml', UTI: 'public.svg-image', dialogTitle: 'Share AERIVA summary' });
  } finally { try { file.delete(); } catch { /* OS cache cleanup remains available if the file is locked. */ } }
}
