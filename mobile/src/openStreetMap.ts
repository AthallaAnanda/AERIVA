export function osmMapUrl(lat: unknown, lon: unknown): string | null {
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const west = Math.max(-180, lon - 0.01), east = Math.min(180, lon + 0.01);
  const south = Math.max(-90, lat - 0.007), north = Math.min(90, lat + 0.007);
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(`${west},${south},${east},${north}`)}&layer=mapnik&marker=${encodeURIComponent(`${lat},${lon}`)}`;
}

export function osmPlaceUrl(lat: unknown, lon: unknown): string | null {
  if (!osmMapUrl(lat, lon)) return null;
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
}
