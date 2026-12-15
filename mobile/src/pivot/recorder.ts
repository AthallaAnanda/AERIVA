import type { RecordingStore } from './recordingStore';
import type { Clock } from './recordingModel';

export const recorderAvailable = false;
async function unsupported(): Promise<never> { throw new Error('Local recording requires the AERIVA Android or iOS development build.'); }
export function recorderStore(): Promise<RecordingStore> { return unsupported(); }
export async function recoverRecorder() { return unsupported(); }
export async function prepareGps() { return false; }
export async function startGps() { return unsupported(); }
export async function stopGps() {}
export async function gpsHealthy() { return false; }
export function recorderClock(): Clock { return { wall: Date.now(), tick: performance.now(), run: 'unsupported' }; }
export function newActivityId(): string { throw new Error('Native recorder unavailable.'); }
export async function legacyClaimKey(_email: string): Promise<string> { return unsupported(); }
