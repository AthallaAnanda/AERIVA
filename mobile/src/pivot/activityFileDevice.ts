import type { SavedActivity, Point, SensorSample } from './recordingModel';

export async function pickActivityFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
  return null;
}
export async function exportActivityFile(_format: 'gpx' | 'json', _activity: SavedActivity,
  _points: Point[], _sensors: SensorSample[], _stillOpen: () => boolean) {
  throw new Error('Private file export requires Android or iOS.');
}

export async function shareSummaryCard(_svg: string, _stillOpen: () => boolean) {
  throw new Error('Sharing a summary card requires Android or iOS.');
}
