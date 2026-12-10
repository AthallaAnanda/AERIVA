import { displayTime, performanceLabel } from './recordingModel.ts';
import type { SavedActivity } from './recordingModel.ts';

export const cardThemes = {
  dark: { background: '#111111', ink: '#FFFFFF', muted: '#C5C5C5' },
  light: { background: '#F5F5F5', ink: '#111111', muted: '#565656' },
  volt: { background: '#F8DE57', ink: '#111111', muted: '#514608' },
} as const;
export type CardTheme = keyof typeof cardThemes;

export function summaryCard(activity: SavedActivity, aq?: number) {
  const cycling = /cycling/i.test(activity.sport);
  return {
    distance: Number.isFinite(activity.metres) && activity.metres > 0 ? (activity.metres / 1000).toFixed(2) : '—',
    stats: [
      { label: cycling ? 'Avg speed' : 'Avg pace', value: performanceLabel(activity.sport, activity.metres, activity.movingMs) },
      { label: activity.source === 'imported' ? 'Covered time' : 'Active time', value: displayTime(activity.activeMs) },
      ...(aq != null && Number.isFinite(aq) && aq >= 0 ? [{ label: 'US AQI estimate', value: String(aq) }] : []),
    ],
  };
}

// Only derived aggregate fields enter the SVG; never interpolate a title, time stamp, route, or private note.
export function summaryCardSvg(activity: SavedActivity, theme: CardTheme, aq?: number) {
  const { background, ink, muted } = cardThemes[theme];
  const { distance, stats } = summaryCard(activity, aq);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="440" viewBox="0 0 360 220" font-family="sans-serif">
  <rect width="360" height="220" rx="24" fill="${background}"/>
  <text x="22" y="33" font-size="14" font-weight="800" letter-spacing="2" fill="${ink}">AERIVA</text>
  <text x="22" y="109" font-size="57" font-weight="900" fill="${ink}">${distance}</text>
  <text x="24" y="130" font-size="11" font-weight="700" letter-spacing="2" fill="${muted}">KILOMETERS</text>
  <path d="M22 146h316" stroke="${muted}" stroke-opacity=".35"/>
  ${stats.map(({ label, value }, index) => {
    const x = 22 + index * 109;
    return `<text x="${x}" y="176" font-size="17" font-weight="800" fill="${ink}">${value}</text>
    <text x="${x}" y="196" font-size="11" fill="${muted}">${label}</text>`;
  }).join('')}
</svg>`;
}
