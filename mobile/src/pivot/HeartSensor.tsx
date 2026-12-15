import { Label } from './PivotUI';

export function HeartSensor(_props: { record: (at: number, bpm: number) => Promise<void>; recording: boolean }) {
  return <Label light>Bluetooth heart-rate sensors require a native development build.</Label>;
}
