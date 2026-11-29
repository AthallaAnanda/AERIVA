import type { City } from './domain';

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
    const hour = new Date(at).getHours();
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
  return { city, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, hours: forecast(city, from, 48), updatedAt: now };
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
