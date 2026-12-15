import { Platform } from 'react-native';
import type { Point } from '../ApiService';

export async function getDevicePoint(): Promise<Point | null> {
  if (Platform.OS === 'web') {
    if (!navigator.geolocation) throw new Error('Geolocation unavailable');
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }),
        error => error.code === 1 ? resolve(null) : reject(error),
        { maximumAge: 0, timeout: 12000 },
      );
    });
  }

  const location = await import('expo-location');
  if (!(await location.requestForegroundPermissionsAsync()).granted) return null;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const { coords } = await Promise.race([
      location.getCurrentPositionAsync({ accuracy: location.Accuracy.Balanced }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Location timed out')), 12000);
      }),
    ]);
    return { lat: coords.latitude, lon: coords.longitude };
  } finally {
    clearTimeout(timeout);
  }
}
