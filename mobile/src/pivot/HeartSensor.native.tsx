import { useEffect, useRef, useState } from 'react';
import { AppState, PermissionsAndroid, Platform, View } from 'react-native';
import { BleManager, State } from 'react-native-ble-plx';
import type { Device, Subscription } from 'react-native-ble-plx';
import { Button, Label } from './PivotUI';
import { readHeartRate } from './heartRate';

const service = '0000180d-0000-1000-8000-00805f9b34fb';
const measurement = '00002a37-0000-1000-8000-00805f9b34fb';

async function permission() {
  if (Platform.OS !== 'android') return true;
  const needs = Number(Platform.Version) >= 31
    ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const grants = await PermissionsAndroid.requestMultiple(needs);
  return needs.every(item => grants[item] === PermissionsAndroid.RESULTS.GRANTED);
}

export function HeartSensor({ record, recording }: { record: (at: number, bpm: number) => Promise<void>; recording: boolean }) {
  const ble = useRef<BleManager | null>(null);
  const watch = useRef<Subscription[]>([]);
  const activeId = useRef<string | null>(null);
  const clock = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const epoch = useRef(0);
  const lastSaved = useRef(0);
  const recorder = useRef({ record, recording });
  recorder.current = { record, recording };
  const [scan, setScan] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [device, setDevice] = useState<string>();
  const [devices, setDevices] = useState<Device[]>([]);
  const [status, setStatus] = useState('');
  const [reading, setReading] = useState<{ at: number; bpm: number }>();

  const stopScan = () => {
    clearTimeout(clock.current);
    void ble.current?.stopDeviceScan().catch(() => undefined);
  };
  const disconnect = () => {
    epoch.current++;
    stopScan();
    const id = activeId.current;
    activeId.current = null;
    watch.current.forEach(sub => sub.remove());
    watch.current = [];
    if (id) void ble.current?.cancelDeviceConnection(id).catch(() => undefined);
  };
  const clear = () => { setScan(false); setConnecting(false); setDevice(undefined); setReading(undefined); };
  useEffect(() => {
    const state = AppState.addEventListener('change', next => {
      if (next !== 'active' && ble.current) {
        disconnect(); clear(); setStatus('Bluetooth paused outside the app. Reconnect from this screen.');
      }
    });
    return () => {
      state.remove(); disconnect();
      const manager = ble.current;
      ble.current = null;
      if (manager) void manager.destroy().catch(() => undefined);
    };
  }, []);

  const find = async () => {
    disconnect(); clear();
    const turn = ++epoch.current;
    setScan(true); setStatus(''); setDevices([]);
    const current = () => turn === epoch.current;
    try {
      const granted = await permission();
      if (!current()) return;
      if (!granted) { setScan(false); setStatus('Bluetooth permission is off. Recording is not affected.'); return; }
      const manager = ble.current ?? (ble.current = new BleManager());
      const state = await manager.state();
      if (!current()) return;
      if (state !== State.PoweredOn) {
        setScan(false); setStatus('Turn on Bluetooth and allow access, then scan again.'); return;
      }
      await manager.startDeviceScan([service], { allowDuplicates: false }, (error, found) => {
        if (!current()) return;
        if (error) { stopScan(); setScan(false); setStatus('Could not scan for heart-rate sensors.'); return; }
        if (found) setDevices(previous => previous.some(item => item.id === found.id) || previous.length >= 12 ? previous : [...previous, found]);
      });
      if (current()) clock.current = setTimeout(() => {
        if (!current()) return;
        stopScan(); setScan(false); setStatus('Scan finished. Choose a sensor or scan again.');
      }, 12_000);
    } catch {
      if (current()) { stopScan(); setScan(false); setStatus('Bluetooth is unavailable in this build or on this device.'); }
    }
  };

  const connect = async (picked: Device) => {
    disconnect(); clear();
    const turn = ++epoch.current;
    setConnecting(true); setStatus('Connecting…');
    activeId.current = picked.id;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const lost = () => {
      if (turn !== epoch.current) return;
      disconnect(); clear(); setStatus('Sensor disconnected. Your activity is still recording.');
    };
    try {
      const next = await Promise.race([picked.connect().then(peer => peer.discoverAllServicesAndCharacteristics()), new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Connection timeout.')), 10_000);
      })]);
      if (turn !== epoch.current) return;
      setDevice(next.name || next.localName || 'Heart-rate sensor'); setConnecting(false); setStatus('');
      watch.current = [
        next.onDisconnected(lost),
        next.monitorCharacteristicForService(service, measurement, (error, result) => {
          if (turn !== epoch.current) return;
          if (error) { lost(); return; }
          const bpm = readHeartRate(result?.value ?? null);
          if (bpm == null) { setReading(undefined); return; }
          const at = Date.now();
          setReading({ at, bpm });
          if (recorder.current.recording && AppState.currentState === 'active' && at - lastSaved.current >= 5000) {
            lastSaved.current = at;
            void recorder.current.record(at, bpm).catch(() => {
              if (turn === epoch.current) setStatus('Could not store this sensor sample. Your activity is still recording.');
            });
          }
        }),
      ];
    } catch { if (turn === epoch.current) { disconnect(); clear(); setStatus('Could not connect. Check the sensor and retry.'); } }
    finally { clearTimeout(timer); }
  };
  return <View style={{ gap: 8 }}>
    <Label light small>Bluetooth Heart Rate Service · Foreground only. The sensor does not control GPS recording.</Label>
    {device ? <>
      <Label light>{`${device} · ${reading && Date.now() - reading.at < 15_000 ? `${reading.bpm} bpm` : 'No recent reading'}`}</Label>
      <Button secondary onPress={() => { disconnect(); clear(); setStatus('Sensor disconnected.'); }}>Disconnect sensor</Button>
    </> : <>
      <Button secondary disabled={scan || connecting} onPress={() => void find()}>{scan ? 'Scanning for heart-rate sensors…' : 'Scan for heart-rate sensors'}</Button>
      {!connecting && devices.map((item, index) => <Button key={item.id} secondary onPress={() => void connect(item)}>
        {`Connect ${item.name || item.localName || `heart-rate sensor ${index + 1}`}`}
      </Button>)}
    </>}
    {!!status && <Label light small>{status}</Label>}
  </View>;
}
