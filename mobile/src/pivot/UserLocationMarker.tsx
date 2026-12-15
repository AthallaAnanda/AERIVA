import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { Circle, G, Path } from 'react-native-svg';
import type { LocationSubscription } from 'expo-location';

const markerColor = '#175BC4';
const validHeading = (heading: number) => Number.isFinite(heading) && heading >= 0 && heading <= 360;

function useDeviceHeading() {
  const [heading, setHeading] = useState<number>();
  const [foreground, setForeground] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const app = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => app.remove();
  }, []);

  useEffect(() => {
    setHeading(undefined);
    if (!foreground) return;
    if (Platform.OS === 'web') {
      const update = (event: DeviceOrientationEvent & { webkitCompassHeading?: number }) => {
        const value = event.webkitCompassHeading ?? (event.absolute && event.alpha !== null ? 360 - event.alpha : -1);
        if (validHeading(value)) setHeading(value % 360);
      };
      window.addEventListener('deviceorientationabsolute', update);
      window.addEventListener('deviceorientation', update);
      return () => {
        window.removeEventListener('deviceorientationabsolute', update);
        window.removeEventListener('deviceorientation', update);
      };
    }

    let active = true;
    let subscription: LocationSubscription | undefined;
    void (async () => {
      const location = await import('expo-location');
      if (!(await location.getForegroundPermissionsAsync()).granted || !active) return;
      const watcher = await location.watchHeadingAsync(({ accuracy, trueHeading, magHeading }) => {
        if (!active) return;
        const value = validHeading(trueHeading) ? trueHeading : magHeading;
        setHeading(accuracy >= 1 && validHeading(value) ? value % 360 : undefined);
      }, () => { if (active) setHeading(undefined); });
      if (active) subscription = watcher;
      else watcher.remove();
    })().catch(() => { if (active) setHeading(undefined); });
    return () => { active = false; subscription?.remove(); };
  }, [foreground]);

  return heading;
}

export function UserLocationMarker({ x, y, movementHeading }: { x: number; y: number; movementHeading?: number }) {
  const heading = useDeviceHeading() ?? movementHeading;
  return <G x={x} y={y} testID="user-location-marker">
    <Circle cx={0} cy={0} r={14} fill="#162E51" fillOpacity={0.22} />
    {heading !== undefined && <G rotation={heading} testID="user-heading">
      <Path d="M0 -26 L10 -7 L0 -11 L-10 -7 Z" fill={markerColor} stroke="#FFFFFF" strokeWidth={2.5} strokeLinejoin="round" />
    </G>}
    <Circle cx={0} cy={0} r={10} fill={markerColor} stroke="#FFFFFF" strokeWidth={3} />
  </G>;
}
