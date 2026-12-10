import type { SavedActivity, Sport } from './recordingModel.ts';
import { sports } from './recordingModel.ts';

export type CardDraft = {
  audience: 'approved-followers'; sport: Sport; distance100m: number | null; minutes: number; theme: 'sun' | 'night';
};

export function projectCard(activity: SavedActivity, theme: CardDraft['theme']): CardDraft | null {
  const sport = sports.find(value => value === activity.sport);
  if (!sport || activity.source !== 'gps' || activity.activeMs < 60_000 || activity.activeMs > 24 * 3600000 ||
    !Number.isFinite(activity.activeMs) || !Number.isFinite(activity.metres) || activity.metres < 0 || activity.metres > 1_000_000) return null;
  return { audience: 'approved-followers', sport, distance100m: activity.metres ? Math.round(activity.metres / 100) : null,
    minutes: Math.round(activity.activeMs / 60000), theme };
}
