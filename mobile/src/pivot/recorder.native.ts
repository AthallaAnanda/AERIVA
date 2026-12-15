import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import { openDatabaseAsync } from 'expo-sqlite';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { createRecordingStore } from './recordingStore';
import type { RecordingStore } from './recordingStore';
import type { Clock } from './recordingModel';

const task = 'aeriva-sports-location-v1';
const keyName = 'aeriva.recording.cipher.v1';
const keyOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
export const recorderAvailable = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
const run = Crypto.randomUUID();
let open: Promise<RecordingStore> | undefined;
export const recorderClock = (): Clock => ({ wall: Date.now(), tick: performance.now(), run });
export const newActivityId = () => Crypto.randomUUID();
export const legacyClaimKey = (email: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,
  `aeriva:profile:v1:${email.trim().toLowerCase()}`);

async function initialize() {
  const db = await openDatabaseAsync('aeriva-activities-v1.db', { useNewConnection: true });
  try {
    const [{ cipher_version } = {}] = await db.getAllAsync<{ cipher_version: string }>('PRAGMA cipher_version');
    if (!cipher_version) throw new Error('Rebuild AERIVA with encrypted SQLite to use the recorder.');
    let key = await SecureStore.getItemAsync(keyName, keyOptions);
    if (!key) {
      key = Array.from(await Crypto.getRandomBytesAsync(32), byte => byte.toString(16).padStart(2, '0')).join('');
      await SecureStore.setItemAsync(keyName, key, keyOptions);
    }
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Could not unlock the local activity database.');
    await db.execAsync(`PRAGMA key = "x'${key}'";`);
    return await createRecordingStore(db);
  } catch {
    await db.closeAsync().catch(() => undefined);
    // The SQLite error may include its SQL input; never forward it to UI or logs.
    throw new Error('The encrypted activity database could not be opened. Keep your current install and try again.');
  }
}

export function recorderStore() {
  if (!recorderAvailable) return Promise.reject(new Error('Rebuild AERIVA as a development build to record activities.'));
  open ??= initialize().catch(error => { open = undefined; throw error; });
  return open;
}

export async function prepareGps() {
  if (!recorderAvailable || !await TaskManager.isAvailableAsync()) return false;
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) return false;
  // Android uses a user-initiated foreground service, not an always-on background grant.
  if (Platform.OS === 'ios' && !(await Location.requestBackgroundPermissionsAsync()).granted) return false;
  return Location.hasServicesEnabledAsync();
}

export async function startGps() {
  if (AppState.currentState !== 'active') throw new Error('Return to AERIVA to start GPS.');
  await stopGps();
  await Location.startLocationUpdatesAsync(task, {
    accuracy: Location.Accuracy.High, timeInterval: 3000, distanceInterval: 3,
    activityType: Location.ActivityType.Fitness, pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: true,
    ...(Platform.OS === 'android' ? { foregroundService: { notificationTitle: 'AERIVA · Recording',
      notificationBody: 'Location is being saved on this device.', notificationColor: '#F8DE57', killServiceOnDestroy: true } } : {}),
  });
}

export async function stopGps() {
  if (recorderAvailable && await TaskManager.isAvailableAsync() && await Location.hasStartedLocationUpdatesAsync(task)) {
    await Location.stopLocationUpdatesAsync(task);
  }
}

export async function gpsHealthy() {
  return (await Location.getForegroundPermissionsAsync()).granted &&
    (Platform.OS !== 'ios' || (await Location.getBackgroundPermissionsAsync()).granted) &&
    await Location.hasServicesEnabledAsync() && await Location.hasStartedLocationUpdatesAsync(task);
}

export async function recoverRecorder() {
  const store = await recorderStore();
  await store.interruptOtherRun(recorderClock());
  if (!await store.runningGps()) await stopGps();
}

if (recorderAvailable && !TaskManager.isTaskDefined(task)) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(task, async ({ data, error }) => {
    try {
      const store = await recorderStore();
      const active = await store.runningGps();
      if (!active) return;
      if (error) {
        await store.command(active.owner, active.id, 'keep', recorderClock());
        await stopGps();
        return;
      }
      const now = recorderClock();
      await store.locations(active.owner, active.id, (data?.locations ?? []).map(({ timestamp, coords }) => ({
        at: timestamp, lat: coords.latitude, lon: coords.longitude, altitude: coords.altitude, accuracy: coords.accuracy,
      })), now);
      // A new runtime fences callbacks to the old session rather than silently resuming it.
      if (!await store.runningGps()) await stopGps();
    } catch {
      // Report storage/task health in the recorder UI without leaking location or SQL.
      await stopGps().catch(() => undefined);
    }
  });
}
