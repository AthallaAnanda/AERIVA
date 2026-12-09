import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { newProfile } from './domain';
import type { ProfileData } from './domain';

type Data = { email: string | null; profiles: Record<string, ProfileData>; detachedProfiles?: ProfileData[] };
const initial: Data = { email: null, profiles: {} };
const key = 'aeriva:profile:v1';
let writes = Promise.resolve();

export function useLocalProfile() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');

  async function load() {
    try {
      const saved = await AsyncStorage.getItem(key);
      const parsed = saved ? JSON.parse(saved) as Data : initial;
      const cutoff = Date.now() - 90 * 86400000;
      setData(saved ? {
        ...parsed,
        profiles: Object.fromEntries(Object.entries(parsed.profiles).map(([email, profile]) => [
          email, { ...profile, sessions: profile.sessions.filter(row => row.end >= cutoff) },
        ])),
      } : initial);
      setError('');
    } catch {
      setError('Data di perangkat belum bisa dibuka.');
    }
  }

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!data || data === initial) return;
    const payload = JSON.stringify(data);
    writes = writes.then(async () => {
      try {
        await AsyncStorage.setItem(key, payload);
        setError('');
      } catch {
        setError('Perubahan belum tersimpan di perangkat.');
      }
    });
  }, [data]);

  return {
    ready: data !== null, error, load, email: data?.email ?? null,
    hasDetachedData: Boolean(data?.detachedProfiles?.length),
    profile: data?.email ? data.profiles[data.email] : undefined,
    exists: (email: string) => Boolean(data && Object.hasOwn(data.profiles, email)),
    hasPreferences: (email: string) => Boolean(data && Object.hasOwn(data.profiles, email) && data.profiles[email].preferences),
    preferencesFor: (email: string) => data && Object.hasOwn(data.profiles, email) ? data.profiles[email].preferences : undefined,
    signIn: (email: string, name?: string) => setData(current => {
      if (!current) return current;
      const profile = Object.hasOwn(current.profiles, email)
        ? { ...current.profiles[email], ...(name !== undefined && { name }) } : newProfile(name ?? email.split('@')[0]);
      return { ...current, email, profiles: { ...current.profiles, [email]: profile } };
    }),
    signOut: () => setData(current => current && { ...current, email: null }),
    detach: () => setData(current => {
      if (!current?.email) return current;
      const { [current.email]: profile, ...profiles } = current.profiles;
      return { email: null, profiles, detachedProfiles: profile ? [...(current.detachedProfiles ?? []), profile] : current.detachedProfiles };
    }),
    discardDetachedData: () => setData(current => current ? { ...current, detachedProfiles: undefined } : current),
    update: (change: Partial<ProfileData> | ((profile: ProfileData) => Partial<ProfileData>)) => setData(current => {
      if (!current?.email) return current;
      const profile = current.profiles[current.email];
      return { ...current, profiles: { ...current.profiles, [current.email]: { ...profile, ...(typeof change === 'function' ? change(profile) : change) } } };
    }),
  };
}
export type Update = ReturnType<typeof useLocalProfile>['update'];
