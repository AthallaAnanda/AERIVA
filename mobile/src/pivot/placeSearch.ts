import { Platform } from 'react-native';
import { isPoint, referenceAreas } from '../ApiService';
import type { Point } from '../ApiService';

export type MapPlace = { area: string; coordinates: Point };

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

export function localPlaces(query: string): MapPlace[] {
  const tokens = words(query);
  return Object.entries(referenceAreas).flatMap(([area, coordinates]) => {
    // SUB is the airport code people use for Surabaya.
    const names = words(area === 'Surabaya, Gubeng' ? `${area} SUB` : area);
    return tokens.every(token => names.some(name => name.startsWith(token))) ? [{ area, coordinates }] : [];
  });
}

export async function searchMapPlaces(query: string, signal: AbortSignal): Promise<MapPlace[]> {
  const params = new URLSearchParams({ q: query, countrycode: 'ID', limit: '7' });
  const response = await fetch(`https://photon.komoot.io/api/?${params}`, {
    signal, credentials: 'omit',
    headers: Platform.OS === 'web' ? { Accept: 'application/json' } : {
      Accept: 'application/json', 'User-Agent': 'AERIVA/1.0 (https://github.com/AthallaAnanda/AERIVA)',
    },
  });
  if (!response.ok) throw new Error('Place search unavailable');
  const data = await response.json();
  if (!Array.isArray(data?.features)) throw new Error('Invalid place results');
  const features: ({ properties?: Record<string, unknown>; geometry?: { type?: unknown; coordinates?: unknown } } | null)[] = data.features;
  return features.slice(0, 7).flatMap(feature => {
    const props = feature?.properties;
    const pair = feature?.geometry?.coordinates;
    if (props?.countrycode !== 'ID' || typeof props.name !== 'string' || !props.name.trim() ||
        feature?.geometry?.type !== 'Point' || !Array.isArray(pair)) return [];
    const coordinates = { lat: pair[1], lon: pair[0] };
    if (!isPoint(coordinates)) return [];
    const area = [...new Set([props.name, props.city, props.state, props.country].flatMap(part =>
      typeof part === 'string' && part.trim() ? [part.trim()] : []))].join(', ');
    return [{ area, coordinates }];
  });
}
