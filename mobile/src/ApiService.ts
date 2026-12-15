import type { City } from './domain';
import type { AirCell, AirReading } from './pivot/routeAir';

const dev = typeof __DEV__ !== 'undefined' && __DEV__;
export const demoMode = dev && process.env.EXPO_PUBLIC_USE_MOCKS === '1';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request(base: string, path: string, options: { token?: string; body?: object; method?: 'PATCH' | 'DELETE' | 'PUT' } = {}): Promise<unknown> {
  let url: URL;
  try {
    url = new URL(base);
    if (url.username || url.password || (url.protocol !== 'https:' && !(dev && url.protocol === 'http:'))) throw new Error();
  } catch {
    throw new ApiError(503, 'API URL is not configured.');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${url.origin}${path}`, {
      method: options.method ?? (options.body ? 'POST' : 'GET'),
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
      redirect: 'error',
    });
    if (!response.ok) {
      const registering = path === '/api/v1/auth/register';
      if ((response.status === 400 || response.status === 422) && (registering || path === '/api/v1/auth/login')) {
        const { error } = object(await response.json().catch(() => null));
        if (controller.signal.aborted) throw new ApiError(504, 'The request took too long.');
        throw new ApiError(response.status, authValidationMessage(error, registering));
      }
      const message = response.status === 409 ? 'This email already has an account. Log in instead.'
        : response.status === 429 ? 'Too many requests. Try again later.'
        : response.status === 422 || response.status === 400 ? 'The server could not use these details.'
        : 'The service could not complete the request.';
      throw new ApiError(response.status, message);
    }
    if (response.status === 204) return;
    try {
      return await response.json();
    } catch {
      if (controller.signal.aborted) throw new ApiError(504, 'The request took too long.');
      throw new ApiError(502, 'The service returned an unexpected response.');
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(controller.signal.aborted ? 504 : 0, controller.signal.aborted
      ? 'The request took too long.' : 'Could not connect. Check your internet connection and try again.');
  } finally {
    clearTimeout(timeout);
  }
}

const core = () => process.env.EXPO_PUBLIC_AERIVA_BASE_URL || 'https://apayapapaya.stei.site';
const integrator = () => process.env.EXPO_PUBLIC_INTEGRATION_URL || 'https://apayapapaya.stei.site';
export const hasIntegrationUrl = Boolean(integrator());
const activityService = () => process.env.EXPO_PUBLIC_ACTIVITY_URL || '';
export const hasRouteAirUrl = Boolean(activityService());
export const communityPreview = dev && process.env.EXPO_PUBLIC_COMMUNITY_PREVIEW === '1' && Boolean(activityService());
export function communityRequest(token: string, path: string, options: { method?: 'PUT' | 'DELETE'; body?: object } = {}) {
  if (!communityPreview) throw new ApiError(503, 'Community is not enabled in this build.');
  return request(activityService(), `/api/v1/community${path}`, { ...options, token });
}
const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

function authValidationMessage(error: unknown, registering: boolean) {
  const { code, message } = object(error);
  if (code === 'INVALID_REQUEST' && typeof message === 'string' && message.startsWith('Periksa parameter: ')) {
    const fields = message.slice('Periksa parameter: '.length).replace(/\.$/, '').split(', ');
    if (fields.includes('body.email')) return 'Alamat email tidak diterima server. Periksa ejaan dan domain email.';
    if (fields.includes('body.password')) return registering
      ? 'Gunakan kata sandi dengan panjang 12–128 karakter.'
      : 'Periksa kata sandi. Panjangnya maksimal 128 karakter.';
    if (registering && fields.includes('body.name')) return 'Isi nama dengan 1–100 karakter.';
  }
  return registering
    ? 'Data pendaftaran ditolak server. Periksa nama, email, dan kata sandi.'
    : 'Data login ditolak server. Periksa format email dan kata sandi.';
}

const isInstant = (value: unknown): value is string =>
  typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) && Number.isFinite(Date.parse(value));

export type UserSession = { token: string; expiresAt: number; name: string; email: string; accountId?: number; recordingOwner?: string };
export async function authenticate(email: string, password: string, name?: string): Promise<UserSession> {
  if (name !== undefined) await request(core(), '/api/v1/auth/register', { body: { name, email, password } });
  let data: Record<string, unknown>;
  try {
    data = object(await request(core(), '/api/v1/auth/login', { body: { email, password } }));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw new ApiError(401, 'Email or password is incorrect.');
    throw error;
  }
  const { access_token: token, expires_in: seconds } = data;
  if (typeof token !== 'string' || !token || typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    throw new ApiError(502, 'The server did not return a valid session.');
  }
  const expiresAt = Date.now() + seconds * 1000;
  const user = object(await request(core(), '/api/v1/auth/me', { token }));
  if (typeof user.name !== 'string' || typeof user.email !== 'string') {
    throw new ApiError(502, 'The server did not return your profile.');
  }
  return { token, expiresAt, name: user.name, email: user.email,
    ...(typeof user.id === 'number' && Number.isSafeInteger(user.id) && user.id > 0 ? { accountId: user.id } : {}),
    ...(typeof user.recording_id === 'string' && /^[a-f0-9]{64}$/.test(user.recording_id) ? { recordingOwner: user.recording_id } : {}) };
}

export async function requestRegistrationCode(email: string) {
  await request(core(), '/api/v1/auth/registration-code', { body: { email } });
}

export async function verifyRegistrationCode(email: string, code: string) {
  const data = object(await request(core(), '/api/v1/auth/registration-code/verify', { body: { email, code } }));
  if (typeof data.verification_token !== 'string' || !/^[\w-]{43}$/.test(data.verification_token)) {
    throw new ApiError(502, 'The server did not return email verification.');
  }
  return data.verification_token;
}

export async function registerVerified(email: string, name: string, password: string, verification_token: string) {
  await request(core(), '/api/v1/auth/register-verified', { body: { email, name, password, verification_token } });
}

export async function requestPasswordReset(email: string) {
  await request(core(), '/api/v1/auth/password-reset', { body: { email } });
}

export function resetTokenFromLink(value: string) {
  const parts = value.trim().split('#');
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) return null;
  try {
    const url = new URL(parts[0]);
    return url.origin === new URL(core()).origin && url.pathname === '/api/v1/auth/reset'
      && !url.username && !url.password && !url.search ? parts[1] : null;
  } catch { return null; }
}

export async function confirmPasswordReset(token: string, password: string) {
  await request(core(), '/api/v1/auth/password-reset/confirm', { body: { token, password } });
}

export async function changePassword(token: string, currentPassword: string, newPassword: string) {
  await request(core(), '/api/v1/auth/change-password', {
    token,
    body: { current_password: currentPassword, new_password: newPassword },
  });
}

export async function updateAccountName(token: string, name: string) {
  const profile = object(await request(core(), '/api/v1/auth/me', { token, method: 'PATCH', body: { name } }));
  if (typeof profile.name !== 'string' || !profile.name.trim()) throw new ApiError(502, 'The service did not return your updated name.');
  return profile.name;
}

export async function deleteAccount(token: string, password: string) {
  try {
    await request(core(), '/api/v1/auth/me', { token, method: 'DELETE', body: { password } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) throw new ApiError(403, 'The password is incorrect.');
    throw error;
  }
}

export type Point = { lat: number; lon: number };
export function isPoint(raw: unknown): raw is Point {
  const { lat, lon } = object(raw);
  return typeof lat === 'number' && Math.abs(lat) <= 90 && typeof lon === 'number' && Math.abs(lon) <= 180;
}

export const referenceAreas: Readonly<Record<string, Point>> = {
  'Kebayoran Baru, Jakarta Selatan': { lat: -6.2447, lon: 106.8000 },
  'Bandung, Coblong': { lat: -6.8850, lon: 107.6131 },
  'Jakarta Pusat, Gambir': { lat: -6.1766, lon: 106.8306 },
  'Gelora Bung Karno, Jakarta Pusat': { lat: -6.2186, lon: 106.8024 },
  'Kebayoran Lama, Jakarta Selatan': { lat: -6.2444, lon: 106.7764 },
  'Mampang Prapatan, Jakarta Selatan': { lat: -6.252, lon: 106.824 },
  'Setiabudi, Jakarta Selatan': { lat: -6.221, lon: 106.830 },
  'Surabaya, Gubeng': { lat: -7.2746, lon: 112.7580 },
};

export async function getSessionHistory(token: string, area: string, start: number, end: number) {
  if (!Object.hasOwn(referenceAreas, area)) return null;
  const { lat, lon } = referenceAreas[area];
  const query = new URLSearchParams({
    lat: String(lat), lon: String(lon), start: new Date(start).toISOString(), end: new Date(end).toISOString(),
  });
  const data = object(await request(core(), `/api/v1/environment/session-history?${query}`, { token }));
  const rows = new Map<number, Record<string, unknown>[]>();
  if (Array.isArray(data.periods)) for (const raw of data.periods) {
    const period = object(raw);
    if (isInstant(period.start) && Array.isArray(period.indicators)) rows.set(Date.parse(period.start), period.indicators.map(object));
  }
  const hour = 3600000;
  const peak = (type: string) => {
    let highest = -Infinity;
    for (let instant = Math.floor(start / hour) * hour; instant < end; instant += hour) {
      const value = rows.get(instant)?.find(item => item.type === type && item.status === 'available')?.value;
      if (typeof value !== 'number' || !Number.isFinite(value)) return null;
      highest = Math.max(highest, value);
    }
    return Number.isFinite(highest) ? highest : null;
  };
  const heat = peak('apparent_temperature'), rain = peak('rain_amount');
  return heat === null && rain === null ? null : { heat, rain };
}

const metrics = {
  us_aqi: 'Air quality (US AQI)',
  apparent_temperature: 'Feels like',
  uv_index: 'UV index',
  precipitation_probability: 'Rain chance',
} as const;

function forecastReadings(items: unknown[]) {
  const indicators = items.map(object);
  return Object.entries(metrics).map(([type, label]) => {
    const reading = indicators.find(item => item.type === type);
    const value = reading?.status === 'available' && typeof reading.value === 'number' && Number.isFinite(reading.value)
      ? reading.value : null;
    return { label, value, unit: typeof reading?.unit === 'string' && reading.unit !== 'index' ? reading.unit : '' };
  });
}

export type LiveOutlookData = {
  generatedAt: string;
  warning: string | null;
  warnings: { headline: string; effective: string; expires: string }[];
  warningAvailable: boolean;
  rainMode: 'B' | null;
  periods: {
    start: string;
    values: ForecastValues;
    levels: Record<'air' | 'heat' | 'uv' | 'rain', number | null>;
  }[];
};

const forecastFields = { air: 'us_aqi', heat: 'apparent_temperature', uv: 'uv_index',
  rain: 'rain_amount', rainChance: 'precipitation_probability', pm25: 'pm2_5' } as const;
export type ForecastValues = Record<keyof typeof forecastFields, number | null>;
export const forecastDay = (offset: number, now = Date.now()) => courtSlotWindow(offset, now).start;

export async function getRouteAir(token: string, cells: readonly AirCell[]) {
  const query = cells.map(({ row, col, at }) => ({ row, col, at }));
  const result = object(await request(activityService(), '/api/v1/route-air', { token, body: { cells: query } }));
  if (result.source !== 'cams_global' || result.resolution_hours !== 3 || !isInstant(result.checked_at) || !Array.isArray(result.readings)) {
    throw new ApiError(502, 'The model response could not be verified.');
  }
  const key = ({ at, row, col }: AirCell) => `${at}:${row}:${col}`;
  const requested = new Set(cells.map(key));
  const readings = result.readings.flatMap((value): AirReading[] => {
    const { at, row, col, aq, pm25 } = object(value);
    if (typeof at !== 'number' || typeof row !== 'number' || typeof col !== 'number' || !requested.delete(key({ at, row, col }))) return [];
    const valid = (n: unknown, cap: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= cap ? n : null;
    return [{ row, col, at, aq: valid(aq, 1000), pm25: valid(pm25, 5000) }];
  });
  return { readings, checkedAt: result.checked_at };
}

export async function getLiveOutlook(token: string, place: string | Point, day: string, now = Date.now()): Promise<LiveOutlookData> {
  const point = typeof place === 'string' ? (Object.hasOwn(referenceAreas, place) ? referenceAreas[place] : undefined) : place;
  if (!isPoint(point)) throw new ApiError(422, 'Choose a valid location or one of the available areas.');
  const hour = 3600000;
  const utcHorizon = Math.floor(now / (24 * hour)) * 24 * hour + 5 * 24 * hour;
  const start = new Date(Math.max(Date.parse(day), Math.floor(now / hour) * hour + hour));
  // Today is a rolling outlook so it still has a full timeline late at night.
  const end = new Date(Math.min((day === forecastDay(0, now) ? start.getTime() : Date.parse(day)) + 24 * hour, utcHorizon));
  if (!(start < end)) throw new ApiError(422, 'Forecast is not available for this date.');
  const query = new URLSearchParams({ lat: String(point.lat), lon: String(point.lon), start: start.toISOString(), end: end.toISOString() });
  const data = object(await request(core(), `/api/v1/environment/planning-data?${query}`, { token }));
  if (!Array.isArray(data.periods) || typeof data.generated_at !== 'string' || !Number.isFinite(Date.parse(data.generated_at))) {
    throw new ApiError(502, 'The forecast response is incomplete.');
  }
  const periods = data.periods.flatMap(entry => {
    const period = object(entry);
    if (typeof period.start !== 'string' || !Number.isFinite(Date.parse(period.start)) || !Array.isArray(period.indicators)) return [];
    if (Date.parse(period.start) < start.getTime() || Date.parse(period.start) >= end.getTime()) return [];
    const levels = object(period.levels);
    const indicators = period.indicators.map(object);
    const value = (type: string) => {
      const reading = indicators.find(item => item.type === type && item.status === 'available');
      return typeof reading?.value === 'number' && Number.isFinite(reading.value) ? reading.value : null;
    };
    const level = (name: string) => {
      const score = levels[name];
      return typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= 3 ? score : null;
    };
    return [{ start: period.start,
      values: { air: value(forecastFields.air), heat: value(forecastFields.heat), uv: value(forecastFields.uv),
        rain: value(forecastFields.rain), rainChance: value(forecastFields.rainChance), pm25: value(forecastFields.pm25) },
      levels: { air: level('air'), heat: level('heat'), uv: level('uv'), rain: level('rain') },
    }];
  }).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const warnings = (Array.isArray(data.warnings) ? data.warnings : []).flatMap(raw => {
    const { headline, effective, expires } = object(raw);
    return typeof headline === 'string' && isInstant(effective) && isInstant(expires) && Date.parse(effective) < Date.parse(expires)
      ? [{ headline, effective, expires }] : [];
  });
  const warningAvailable = data.warning_status === 'available';
  const active = warnings.find(item => Date.parse(item.effective) <= now && now < Date.parse(item.expires));
  const warning = active?.headline ?? (warningAvailable ? null : 'Official warnings could not be checked.');
  return { generatedAt: data.generated_at, periods, warning, warnings, warningAvailable, rainMode: data.rain_mode === 'B' ? 'B' : null };
}

export async function getPartnerCatalog(token: string, source: 'LocalLoop' | 'CourtSlot') {
  const route = source === 'LocalLoop' ? 'events' : 'facilities';
  const response = object(await request(integrator(), `/api/${route}`, { token }));
  if (response.status === 'available') {
    const { items } = object(response.data);
    if (Array.isArray(items)) return { status: 'available' as const, count: items.length };
  }
  return { status: response.status === 'not_configured' ? 'not_configured' as const : 'unavailable' as const };
}

const facilityPath = '/api/facilities';
const facilityId = /^[A-Za-z0-9_-]{1,80}$/;
type TimeRange = { start: string; end: string };
export type PublicFacility = {
  id: string; name: string; type: string; address: string; status: 'open' | 'closed'; location: Point | null;
};
export type CourtSlot = TimeRange & { unitId: string; status: 'available' | 'full' | 'closed'; remaining: number | null };

export function courtSlotWindow(day: number, now = Date.now()): TimeRange {
  // WIB has a fixed UTC+7 offset. Request a full half-open local day.
  const hour = 3600000;
  const start = Math.floor((now + 7 * hour) / (24 * hour)) * 24 * hour - 7 * hour + day * 24 * hour;
  return { start: new Date(start).toISOString(), end: new Date(start + 24 * hour).toISOString() };
}

function serviceFailure(source: 'CourtSlot' | 'LocalLoop' | 'AERIVA', status: number) {
  const message = status === 0 ? 'Tidak bisa terhubung. Periksa koneksi internet lalu coba lagi.'
    : status === 429 ? `${source} sedang menerima terlalu banyak permintaan. Coba lagi nanti.`
    : status === 404 && source === 'CourtSlot' ? 'Fasilitas ini tidak ditemukan di CourtSlot.'
    : status === 404 && source === 'LocalLoop' ? 'Acara ini tidak lagi tersedia di LocalLoop.'
    : status === 422 && source === 'AERIVA' ? 'Waktu slot berada di luar cakupan prakiraan AERIVA.'
    : (status === 400 || status === 422) && source === 'LocalLoop' ? 'Pilihan acara atau distrik tidak valid.'
    : status === 400 || status === 422 ? 'Rentang atau pilihan fasilitas tidak valid.'
    : status === 409 ? 'Data ketersediaan berubah. Muat ulang daftar slot.'
    : `${source} belum bisa diakses saat ini.`;
  return new ApiError(status, message);
}

async function courtRequest(path: string, token: string) {
  if (!integrator()) throw new ApiError(503, 'URL layanan integrasi belum disiapkan.');
  let result: Record<string, unknown>;
  try {
    result = object(await request(integrator(), path, { token }));
  } catch (error) {
    throw error instanceof ApiError && error.status === 401 ? error
      : serviceFailure('CourtSlot', error instanceof ApiError ? error.status : 502);
  }
  if (result.status === 'available') return object(result.data);
  if (result.status === 'not_configured') throw new ApiError(503, 'Sambungan CourtSlot belum disiapkan.');
  const status = typeof result.http_status === 'number' ? result.http_status : 503;
  // An upstream credential failure must not sign the mobile user out.
  throw serviceFailure('CourtSlot', status === 401 || status === 403 ? 503 : status);
}

function parseFacility(raw: unknown): PublicFacility {
  const { id, name, type, address, status, location } = object(raw);
  if (typeof id !== 'string' || !facilityId.test(id) || typeof name !== 'string' || !name.trim()
      || typeof type !== 'string' || typeof address !== 'string' || (status !== 'open' && status !== 'closed')) {
    throw serviceFailure('CourtSlot', 502);
  }
  return { id, name, type, address, status, location: isPoint(location) ? { lat: location.lat, lon: location.lon } : null };
}

export async function getPublicFacilities(token: string) {
  const data = await courtRequest(`${facilityPath}?limit=100`, token);
  if (!Array.isArray(data.items)) throw serviceFailure('CourtSlot', 502);
  return { items: data.items.map(parseFacility), hasMore: typeof data.next_cursor === 'string' };
}

export async function getPublicFacility(token: string, id: string) {
  if (!facilityId.test(id)) throw serviceFailure('CourtSlot', 400);
  const facility = parseFacility(await courtRequest(`${facilityPath}/${id}`, token));
  if (facility.id !== id) throw serviceFailure('CourtSlot', 502);
  return facility;
}

export async function getFacilitySlots(token: string, id: string, range: TimeRange) {
  if (!facilityId.test(id)) throw serviceFailure('CourtSlot', 400);
  return parseSlots(await courtRequest(`${facilityPath}/${id}/availability?${new URLSearchParams(range)}`, token), id, range);
}

function parseSlots(data: Record<string, unknown>, id: string, range: TimeRange) {
  if (data.facility_id !== id || !Array.isArray(data.slots) || !isInstant(data.updated_at)) {
    throw serviceFailure('CourtSlot', 502);
  }
  const slots = data.slots.map((raw): CourtSlot => {
    const { start, end, status, unit_id: unitId, remaining_capacity: remaining } = object(raw);
    if (!isInstant(start) || !isInstant(end) || Date.parse(start) >= Date.parse(end)
        || Date.parse(start) < Date.parse(range.start) || Date.parse(end) > Date.parse(range.end)
        || typeof unitId !== 'string' || (status !== 'available' && status !== 'full' && status !== 'closed')) {
      throw serviceFailure('CourtSlot', 502);
    }
    return { start, end, unitId, status, remaining: typeof remaining === 'number' && Number.isInteger(remaining) && remaining >= 0 ? remaining : null };
  });
  return { slots, updatedAt: data.updated_at };
}

const cautionLabels = { good: 'Rendah', moderate: 'Perhatian', caution: 'Waspada', high_caution: 'Tinggi' } as const;

export async function getSlotAssessment(token: string, { lat, lon }: Point, { start, end }: TimeRange) {
  const query = new URLSearchParams({ lat: String(lat), lon: String(lon), start, end });
  let data: Record<string, unknown>;
  try {
    data = object(await request(core(), `/api/v1/environment/assessment?${query}`, { token }));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw error;
    throw serviceFailure('AERIVA', error instanceof ApiError ? error.status : 502);
  }
  return parseAssessment(data, { start, end });
}

function parseAssessment(data: Record<string, unknown>, { start, end }: TimeRange) {
  if (!isInstant(data.generated_at) || !Array.isArray(data.periods)
      || (data.data_status !== 'available' && data.data_status !== 'partial')) throw serviceFailure('AERIVA', 502);
  const periods = data.periods.map(raw => {
    const { start: from, end: to, caution_level: level, assessment_status: status, indicators } = object(raw);
    if (!isInstant(from) || !isInstant(to) || Date.parse(from) >= Date.parse(to)
        || Date.parse(from) < Date.parse(start) || Date.parse(to) > Date.parse(end)
        || !Array.isArray(indicators)) throw serviceFailure('AERIVA', 502);
    const readings = forecastReadings(indicators);
    const caution = status === 'available' && readings.every(reading => reading.value !== null)
      && typeof level === 'string' && Object.hasOwn(cautionLabels, level)
      ? cautionLabels[level as keyof typeof cautionLabels] : null;
    return { start: from, end: to, readings, caution };
  });
  return { generatedAt: data.generated_at, partial: data.data_status === 'partial', periods };
}

export type LocalEvent = {
  id: number; title: string; description: string; category: string; location: string;
  format: 'online' | 'in_person' | null; time: TimeRange | null; point: Point | null; posterUrl?: string;
};
type IntegrationResult<T> = { status: 'available'; data: T }
  | { status: 'unavailable' | 'not_configured' | 'location_required' | 'time_required' | 'not_applicable'; httpStatus?: number };

function parseSource<T>(raw: unknown, parse: (data: Record<string, unknown>) => T): IntegrationResult<T> {
  const { status, data, http_status: httpStatus } = object(raw);
  if (status === 'available') {
    try { return { status, data: parse(object(data)) }; } catch { return { status: 'unavailable', httpStatus: 502 }; }
  }
  if (status === 'not_configured' || status === 'location_required' || status === 'time_required' || status === 'not_applicable') return { status };
  return { status: 'unavailable', httpStatus: typeof httpStatus === 'number' ? httpStatus : 502 };
}

function requireEvent<T>(result: IntegrationResult<T>) {
  if (result.status === 'available') return result.data;
  if (result.status === 'not_configured') throw new ApiError(503, 'Sambungan LocalLoop belum disiapkan.');
  const status = result.httpStatus;
  throw serviceFailure('LocalLoop', status === 401 || status === 403 ? 503 : status ?? 502);
}

const validEventId = (id: unknown): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0;
const eventText = (value: unknown) => typeof value === 'string' ? value.trim() : '';
function parseEvent(raw: unknown, expected?: number): LocalEvent {
  const { id, title, status, description, category, location, event_format: format, starts_at: start, ends_at: end,
    latitude: lat, longitude: lon, poster_url: posterUrl } = object(raw);
  if (!validEventId(id) || (expected !== undefined && id !== expected) || !eventText(title) || status !== 'published') {
    throw serviceFailure('LocalLoop', 502);
  }
  const point = { lat, lon };
  const safePoster = typeof posterUrl === 'string' && /^https:\/\/[^\s]+$/i.test(posterUrl.trim()) ? posterUrl.trim() : undefined;
  return { id, title: eventText(title), description: eventText(description), category: eventText(category), location: eventText(location),
    format: format === 'online' || format === 'in_person' ? format : null,
    time: isInstant(start) && isInstant(end) && Date.parse(start) < Date.parse(end) ? { start, end } : null,
    point: isPoint(point) ? point : null, ...(safePoster ? { posterUrl: safePoster } : {}) };
}

function eventsRequest(path: string, token: string) {
  if (!integrator()) throw new ApiError(503, 'URL layanan integrasi belum disiapkan.');
  return request(integrator(), path, { token });
}

export async function getLocalEvents(token: string) {
  return requireEvent(parseSource(await eventsRequest('/api/events', token), ({ items }) => {
    if (!Array.isArray(items)) throw serviceFailure('LocalLoop', 502);
    return items.map(item => parseEvent(item)).sort((a, b) =>
      (a.time ? Date.parse(a.time.start) : Infinity) - (b.time ? Date.parse(b.time.start) : Infinity) || a.id - b.id);
  }));
}

export async function getLocalEvent(token: string, id: number) {
  if (!validEventId(id)) throw serviceFailure('LocalLoop', 400);
  return requireEvent(parseSource(await eventsRequest(`/api/events/${id}`, token), data => parseEvent(data, id)));
}

export async function getEventOutlook(token: string, id: number, point?: Point) {
  if (!validEventId(id) || (point && !isPoint(point))) throw serviceFailure('LocalLoop', 400);
  const query = new URLSearchParams({ event_id: String(id) });
  if (point) { query.set('lat', String(point.lat)); query.set('lon', String(point.lon)); }
  const response = object(await eventsRequest(`/api/event-outlook?${query}`, token));
  const event = requireEvent(parseSource(response.event, data => parseEvent(data, id)));
  return { event, environment: parseSource(response.environment, data => {
    if (!event.time || event.format !== 'in_person') throw serviceFailure('AERIVA', 502);
    return parseAssessment(data, event.time);
  }) };
}

export async function getVisitPreview(token: string, eventId: number, id: string, { start, end }: CourtSlot) {
  if (!validEventId(eventId) || !facilityId.test(id) || !isInstant(start) || !isInstant(end) || Date.parse(start) >= Date.parse(end)) {
    throw serviceFailure('CourtSlot', 400);
  }
  const range = { start, end };
  const query = new URLSearchParams({ event_id: String(eventId), facility_id: id, ...range });
  const result = object(await eventsRequest(`/api/visit-preview?${query}`, token));
  if (result.is_reservation_confirmation !== false) throw new ApiError(502, 'Pratinjau kunjungan belum bisa dimuat.');
  return {
    event: parseSource(result.event, data => parseEvent(data, eventId)),
    facility: parseSource(result.facility, data => {
      const facility = parseFacility(data);
      if (facility.id !== id) throw serviceFailure('CourtSlot', 502);
      return facility;
    }),
    availability: parseSource(result.availability, data => parseSlots(data, id, range)),
    environment: parseSource(result.environment, data => parseAssessment(data, range)),
  };
}

export type Hour = { hour: number; at: number; temperature: number; rain: number; aqi: number; uv: number; humidity: number; sunny: boolean };
export type Outlook = { city: City; timezone: string; hours: readonly Hour[]; updatedAt: number };

const hours: readonly Omit<Hour, 'at' | 'humidity'>[] = [
  { hour: 7, temperature: 22, rain: 10, aqi: 38, uv: 1, sunny: true },
  { hour: 8, temperature: 23, rain: 10, aqi: 41, uv: 2, sunny: true },
  { hour: 9, temperature: 24, rain: 15, aqi: 44, uv: 4, sunny: true },
  { hour: 10, temperature: 26, rain: 20, aqi: 48, uv: 5, sunny: true },
  { hour: 11, temperature: 28, rain: 25, aqi: 51, uv: 7, sunny: true },
  { hour: 12, temperature: 29, rain: 30, aqi: 53, uv: 8, sunny: false },
  { hour: 13, temperature: 30, rain: 45, aqi: 52, uv: 7, sunny: false },
  { hour: 14, temperature: 28, rain: 65, aqi: 47, uv: 5, sunny: false },
  { hour: 15, temperature: 27, rain: 70, aqi: 43, uv: 3, sunny: false },
];

export function forecast(city: City, from: number, count: number): Hour[] {
  const offset = city === 'Jakarta' ? 4 : city === 'Yogyakarta' ? 2 : 0;
  return Array.from({ length: count }, (_, i) => {
    const at = from + i * 3600000;
    const hour = new Date(at + 7 * 3600000).getUTCHours();
    const entry = hours.find(value => value.hour === hour);
    return {
      hour, at, humidity: 64 + (hour % 5) * 4, temperature: (entry?.temperature ?? (hour < 7 ? 21 : 26)) + offset,
      rain: entry?.rain ?? (hour > 15 && hour < 20 ? 55 : 20), aqi: (entry?.aqi ?? 46) + offset * 6,
      uv: entry?.uv ?? (hour === 16 ? 2 : 0), sunny: entry?.sunny ?? false,
    };
  });
}

export async function getOutlook(city: City = 'Bandung', now = Date.now()): Promise<Outlook> {
  const from = Math.floor(now / 3600000) * 3600000;
  return { city, timezone: 'WIB', hours: forecast(city, from, 48), updatedAt: now };
}

export const activities = ['Jalan kaki', 'Lari', 'Bersepeda', 'Perjalanan harian', 'Aktivitas luar ruang'] as const;
export type Activity = typeof activities[number];

export function validateSignIn(email: string, password: string) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return { field: 'email', message: 'Masukkan alamat email yang valid.' } as const;
  }
  if (password.length < 8) {
    return { field: 'password', message: 'Gunakan minimal 8 karakter.' } as const;
  }
  return null;
}

export function time(hour: number) {
  return `${String(hour).padStart(2, '0')}.00`;
}
