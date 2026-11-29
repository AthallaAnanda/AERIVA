const BASE_URL = 'https://apayapapaya.stei.site';

export type CoreSession = { access_token: string; token_type: string; expires_in: number };
export type PlanningReading = { type: string; value: number | null; unit: string; status: string; source: string | null; updated_at: string | null };
export type PlanningPeriod = { start: string; end: string; indicators: PlanningReading[]; levels: Record<string, number | null> };
export type PlanningData = { generated_at: string; timezone: string; warning_status: 'available' | 'unavailable'; warnings: unknown[]; periods: PlanningPeriod[] };
export type Recommendation = { status: 'available' | 'insufficient_data'; recommended_period: { start: string; end: string; caution_level: string } | null; reasons: string[]; message: string; generated_at: string };
export type UserData<T> = { revision: number; data: T | null };

export async function userDataRequest<T>(token: string, payload?: { revision: number; data: T }): Promise<UserData<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`${BASE_URL}/api/v1/user-data`, {
      method: payload ? 'PUT' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
      body: payload ? JSON.stringify(payload) : undefined, signal: controller.signal,
    });
    if (response.status === 409) throw new Error('Data berubah di perangkat lain. Data di perangkat ini belum ditimpa; sinkronisasi dihentikan.');
    if (response.status === 401) throw new Error('Sesi berakhir. Masuk kembali untuk menyinkronkan data.');
    if (response.status === 413) throw new Error('Data terlalu besar untuk disinkronkan. Data tetap tersimpan di perangkat.');
    if (!response.ok) throw new Error('Data belum bisa disinkronkan. Data tetap tersimpan di perangkat.');
    const result = await response.json();
    if (!Number.isInteger(result.revision) || result.revision < 0 || (!payload && result.data !== null && (typeof result.data !== 'object' || Array.isArray(result.data)))) throw new Error('Respons data akun tidak valid.');
    return result as UserData<T>;
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error instanceof TypeError)) throw new Error('Tidak terhubung. Data tetap tersimpan di perangkat.');
    throw error;
  } finally { clearTimeout(timer); }
}

async function post<T>(path: string, body: object): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 401) throw new Error('Email atau kata sandi salah.');
      if (response.status === 409) throw new Error('Email sudah terdaftar. Silakan masuk.');
      if (response.status === 429) throw new Error('Terlalu banyak percobaan. Coba lagi nanti.');
      if (response.status === 400 || response.status === 422) throw new Error('Periksa kembali data yang dimasukkan.');
      throw new Error('Layanan sedang tidak tersedia. Coba lagi nanti.');
    }
    return data as T;
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error instanceof TypeError)) {
      throw new Error('Tidak dapat terhubung ke layanan. Periksa koneksi dan coba lagi.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function authenticate(email: string, password: string, name?: string): Promise<CoreSession> {
  if (name !== undefined) await post('/api/v1/auth/register', { name, email, password });
  const session = await post<CoreSession>('/api/v1/auth/login', { email, password });
  if (!session?.access_token || session.token_type?.toLowerCase() !== 'bearer') throw new Error('Respons masuk tidak valid.');
  return session;
}

export async function getPlanningData(token: string, lat: number, lon: number, start: Date, end: Date): Promise<PlanningData> {
  const query = new URLSearchParams({ lat: String(lat), lon: String(lon), start: start.toISOString(), end: end.toISOString() });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`${BASE_URL}/api/v1/environment/planning-data?${query}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
    });
    if (response.status === 401) throw new Error('Sesi telah berakhir. Silakan masuk kembali.');
    if (!response.ok) throw new Error('Prakiraan belum dapat dimuat. Coba lagi.');
    const data: PlanningData = await response.json();
    if (!Array.isArray(data?.periods)) throw new Error('Data prakiraan tidak valid.');
    return data;
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error instanceof TypeError)) {
      throw new Error('Tidak dapat terhubung. Periksa koneksi dan coba lagi.');
    }
    throw error;
  } finally { clearTimeout(timeout); }
}

export async function getRecommendation(token: string, lat: number, lon: number, start: Date, end: Date): Promise<Recommendation> {
  const query = new URLSearchParams({ lat: String(lat), lon: String(lon), start: start.toISOString(), end: end.toISOString() });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`${BASE_URL}/api/v1/environment/recommendations?${query}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
    });
    if (!response.ok) throw new Error(response.status === 401 ? 'Sesi telah berakhir. Silakan masuk kembali.' : 'Rekomendasi belum tersedia.');
    const data: Recommendation = await response.json();
    if (!data || !['available', 'insufficient_data'].includes(data.status)) throw new Error('Respons rekomendasi tidak valid.');
    return data;
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error instanceof TypeError)) throw new Error('Koneksi rekomendasi terputus. Coba lagi.');
    throw error;
  } finally { clearTimeout(timeout); }
}
