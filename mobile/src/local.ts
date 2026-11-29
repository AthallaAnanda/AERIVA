import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { newProfile } from './domain';
import type { ProfileData } from './domain';
import { userDataRequest } from './coreApi';

type Sync = { revision: number; dirty: boolean };
type Data = { email: string | null; profiles: Record<string, ProfileData>; sync?: Record<string, Sync> };
const initial: Data = { email: null, profiles: {}, sync: {} };
const key = 'aeriva:profile:v1';
let writes = Promise.resolve();

function validProfile(value: ProfileData | null): value is ProfileData {
  return !!value && typeof value.name === 'string' && Array.isArray(value.sessions) && (value.plans === undefined || Array.isArray(value.plans));
}

export function useLocalProfile() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [syncError, setSyncError] = useState('');
  const [retry, setRetry] = useState(0);
  const dataRef = useRef<Data | null>(null);
  const session = useRef<{ email: string; token: string } | null>(null);
  const busy = useRef(false);
  dataRef.current = data;

  async function load() {
    try {
      const saved = await AsyncStorage.getItem(key);
      const parsed = saved ? JSON.parse(saved) as Data : initial;
      setData({ ...parsed, email: null, sync: parsed.sync ?? {} });
      setError('');
    } catch { setError('Data di perangkat belum bisa dibuka.'); }
  }

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!data) return;
    const payload = JSON.stringify(data);
    writes = writes.then(async () => {
      try { await AsyncStorage.setItem(key, payload); setError(''); }
      catch { setError('Perubahan belum tersimpan di perangkat.'); }
    });
  }, [data]);

  useEffect(() => {
    const active = session.current;
    if (!data || !active || data.email !== active.email || busy.current || syncError) return;
    const status = data.sync?.[active.email];
    const profile = data.profiles[active.email];
    if (!status?.dirty || !profile) return;
    busy.current = true;
    const sent = JSON.stringify(profile);
    void userDataRequest(active.token, { revision: status.revision, data: profile }).catch(async cause => {
      // A timed-out PUT may have succeeded. Only acknowledge an exact match; never overwrite a different version.
      if (!(cause instanceof Error) || !cause.message.includes('Data berubah')) throw cause;
      const remote = await userDataRequest<ProfileData>(active.token);
      if (remote.revision !== status.revision + 1 || JSON.stringify(remote.data) !== sent) throw cause;
      return remote;
    }).then(result => {
      setData(current => {
        if (!current?.profiles[active.email]) return current;
        return { ...current, sync: { ...current.sync, [active.email]: { revision: result.revision, dirty: JSON.stringify(current.profiles[active.email]) !== sent } } };
      });
    }).catch(cause => setSyncError(cause instanceof Error ? cause.message : 'Data belum bisa disinkronkan.'))
      .finally(() => { busy.current = false; setRetry(value => value + 1); });
  }, [data, syncError, retry]);

  async function signIn(email: string, token: string, name?: string) {
    const current = dataRef.current;
    if (!current) throw new Error('Data di perangkat belum siap.');
    const remote = await userDataRequest<ProfileData>(token);
    const existing = current.profiles[email];
    const status = current.sync?.[email];
    if (remote.data !== null && !validProfile(remote.data)) throw new Error('Data akun dari server tidak valid. Data di perangkat tidak diubah.');
    if (status?.dirty && status.revision !== remote.revision) throw new Error('Data berubah di perangkat lain. Data di perangkat ini tidak ditimpa.');
    if (!status && existing && remote.data && JSON.stringify(existing) !== JSON.stringify(remote.data)) throw new Error('Ada data berbeda di perangkat dan server. Data tidak ditimpa; penyatuan perlu dilakukan terlebih dahulu.');
    if (status && status.revision > 0 && remote.data === null) throw new Error('Data akun tidak ditemukan di server. Data di perangkat tidak diubah.');
    const profile = status?.dirty ? existing : remote.data ?? existing ?? newProfile(name ?? email.split('@')[0]);
    if (!profile) throw new Error('Data di perangkat belum siap.');
    const dirty = !!status?.dirty || remote.data === null;
    session.current = { email, token };
    setSyncError('');
    setData({ ...current, email, profiles: { ...current.profiles, [email]: profile }, sync: { ...current.sync, [email]: { revision: remote.revision, dirty } } });
    return profile;
  }

  return {
    ready: data !== null, error, syncError, load, email: data?.email ?? null,
    profile: data?.email ? data.profiles[data.email] : undefined,
    exists: (email: string) => Boolean(data && Object.hasOwn(data.profiles, email)),
    signIn,
    retrySync: () => { setSyncError(''); setRetry(value => value + 1); },
    signOut: () => { session.current = null; setSyncError(''); setData(current => current && { ...current, email: null }); },
    update: (change: Partial<ProfileData> | ((profile: ProfileData) => Partial<ProfileData>)) => setData(current => {
      if (!current?.email) return current;
      const email = current.email, profile = current.profiles[email];
      const status = current.sync?.[email];
      return { ...current, profiles: { ...current.profiles, [email]: { ...profile, ...(typeof change === 'function' ? change(profile) : change) } }, sync: { ...current.sync, ...(status ? { [email]: { ...status, dirty: true } } : {}) } };
    }),
  };
}
export type Update = ReturnType<typeof useLocalProfile>['update'];
