import type { City } from './domain';

const dev = typeof __DEV__ !== 'undefined' && __DEV__;
export const demoMode = dev && process.env.EXPO_PUBLIC_USE_MOCKS === '1';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request(base: string, path: string, options: { token?: string; body?: object } = {}): Promise<unknown> {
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
      method: options.body ? 'POST' : 'GET',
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
const integrator = () => process.env.EXPO_PUBLIC_INTEGRATION_URL || '';
export const hasIntegrationUrl = Boolean(integrator());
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

export type UserSession = { token: string; expiresAt: number; name: string; email: string };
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
  return { token, expiresAt, name: user.name, email: user.email };
}

export const referenceAreas: Readonly<Record<string, { lat: number; lon: number }>> = {
  'Kebayoran Baru, Jakarta Selatan': { lat: -6.2447, lon: 106.8000 },
  'Bandung, Coblong': { lat: -6.8850, lon: 107.6131 },
  'Jakarta Pusat, Gambir': { lat: -6.1766, lon: 106.8306 },
  'Kebayoran Lama, Jakarta Selatan': { lat: -6.2444, lon: 106.7764 },
  'Mampang Prapatan, Jakarta Selatan': { lat: -6.252, lon: 106.824 },
  'Setiabudi, Jakarta Selatan': { lat: -6.221, lon: 106.830 },
  'Surabaya, Gubeng': { lat: -7.2746, lon: 112.7580 },
};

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

export async function getLiveOutlook(token: string, area: string, day: string, now = Date.now()): Promise<LiveOutlookData> {
  const point = Object.hasOwn(referenceAreas, area) ? referenceAreas[area] : undefined;
  if (!point) throw new ApiError(422, 'Choose one of the available areas.');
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
type Point = { lat: number; lon: number };
type TimeRange = { start: string; end: string };
export type PublicFacility = {
  id: string; name: string; type: string; address: string; status: 'open' | 'closed'; location: Point | null;
};
type CourtSlot = TimeRange & { unitId: string; status: 'available' | 'full' | 'closed'; remaining: number | null };

export function courtSlotWindow(day: number, now = Date.now()): TimeRange {
  // WIB has a fixed UTC+7 offset. Request a full half-open local day.
  const hour = 3600000;
  const start = Math.floor((now + 7 * hour) / (24 * hour)) * 24 * hour - 7 * hour + day * 24 * hour;
  return { start: new Date(start).toISOString(), end: new Date(start + 24 * hour).toISOString() };
}

function serviceFailure(source: 'CourtSlot' | 'AERIVA', status: number) {
  const message = status === 0 ? 'Tidak bisa terhubung. Periksa koneksi internet lalu coba lagi.'
    : status === 429 ? `${source} sedang menerima terlalu banyak permintaan. Coba lagi nanti.`
    : status === 404 && source === 'CourtSlot' ? 'Fasilitas ini tidak ditemukan di CourtSlot.'
    : status === 422 && source === 'AERIVA' ? 'Waktu slot berada di luar cakupan prakiraan AERIVA.'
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
  const { lat, lon } = object(location);
  const point = typeof lat === 'number' && Math.abs(lat) <= 90 && typeof lon === 'number' && Math.abs(lon) <= 180
    ? { lat, lon } : null;
  return { id, name, type, address, status, location: point };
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
  const data = await courtRequest(`${facilityPath}/${id}/availability?${new URLSearchParams(range)}`, token);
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
    throw serviceFailure('AERIVA', error instanceof ApiError ? error.status : 502);
  }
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
