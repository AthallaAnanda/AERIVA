export function readHeartRate(encoded: string | null) {
  if (!encoded || encoded.length > 128) return null;
  try {
    const bytes = atob(encoded);
    if (bytes.length < 2) return null;
    const flags = bytes.charCodeAt(0), wide = (flags & 1) !== 0;
    if ((flags & 4) && !(flags & 2)) return null; // The sensor explicitly reports no skin contact.
    if (wide && bytes.length < 3) return null;
    const bpm = bytes.charCodeAt(1) + (wide ? bytes.charCodeAt(2) * 256 : 0);
    return bpm >= 25 && bpm <= 250 ? bpm : null;
  } catch { return null; }
}
