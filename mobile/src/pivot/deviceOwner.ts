import type { UserSession } from '../ApiService';
import type { RecordingIdentity } from './recordingIdentity';

export async function loadDeviceOwner(): Promise<RecordingIdentity | null> { return null; }
export async function bindDeviceOwner(_session: UserSession): Promise<RecordingIdentity | null> { return null; }
export async function forgetDeviceOwner() {}
