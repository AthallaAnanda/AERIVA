import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY, deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';
import type { UserSession } from '../ApiService';
import { verifiedGeneration } from './recordingIdentity';
import type { RecordingIdentity } from './recordingIdentity';

const key = 'aeriva.recording.owner.v1';
const options = { keychainAccessible: AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
export async function loadDeviceOwner(): Promise<RecordingIdentity | null> {
  const raw = await getItemAsync(key, options);
  if (!raw) return null;
  const value = JSON.parse(raw) as Partial<RecordingIdentity> | null;
  return value && typeof value.email === 'string' && typeof value.name === 'string' &&
    typeof value.owner === 'string' && /^[a-f0-9]{64}$/.test(value.owner) ? value as RecordingIdentity : null;
}

export async function bindDeviceOwner(session: UserSession): Promise<RecordingIdentity | null> {
  const generation = session.recordingOwner ? null : verifiedGeneration(session.token, session.accountId);
  const owner = session.recordingOwner ?? (generation && await digestStringAsync(CryptoDigestAlgorithm.SHA256, generation));
  if (!owner) {
    await forgetDeviceOwner();
    return null;
  }
  const identity = { owner, email: session.email, name: session.name };
  await setItemAsync(key, JSON.stringify(identity), options);
  return identity;
}

export async function forgetDeviceOwner() { await deleteItemAsync(key, options); }
