export type RecordingIdentity = { owner: string; email: string; name: string };

const base64url = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function readJwtPayload(value: string) {
  if (value.length % 4 === 1 || value.length > 8192) return null;
  let buffer = 0, bits = 0, utf8 = '';
  for (const character of value) {
    buffer = (buffer << 6) | base64url.indexOf(character);
    bits += 6;
    if (bits < 8) continue;
    bits -= 8;
    utf8 += `%${((buffer >> bits) & 255).toString(16).padStart(2, '0')}`;
  }
  // Hermes does not provide the browser's atob global.
  return JSON.parse(decodeURIComponent(utf8));
}

export function verifiedGeneration(token: string, accountId?: number) {
  if (!Number.isSafeInteger(accountId) || !accountId || accountId <= 0) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(part => !part || !/^[\w-]+$/.test(part))) return null;
    const claims = readJwtPayload(parts[1]);
    // Only used after Core validated the token and returned the matching account.
    if (!claims || claims.sub !== String(accountId) || typeof claims.iss !== 'string' || !claims.iss ||
        typeof claims.session_key !== 'string' || !/^[a-f0-9]{32}$/.test(claims.session_key)) return null;
    return JSON.stringify([claims.iss, accountId, claims.session_key]);
  } catch {
    return null;
  }
}
