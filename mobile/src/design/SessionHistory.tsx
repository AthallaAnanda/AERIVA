import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { getSessionHistory } from '../ApiService';
import type { Session } from '../domain';

const text = { fontFamily: 'SFProText400', color: '#A1A1A6', fontSize: 14 };

export function SessionHistory({ token, session }: { token: string; session: Session }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof getSessionHistory>>>();
  useEffect(() => {
    let active = true;
    void getSessionHistory(token, session.area ?? '', session.start, session.end)
      .then(data => { if (active) setResult(data); })
      .catch(() => { if (active) setResult(null); });
    return () => { active = false; };
  }, [token, session.area, session.start, session.end]);

  if (!result) return <Text accessibilityLiveRegion="polite" style={text}>{result === undefined
    ? 'Checking historical weather…' : 'Conditions unavailable for this time and area.'}</Text>;
  const format = (value: number | null, unit: string) => value === null ? 'Unavailable' : `${Math.round(value * 10) / 10} ${unit}`;
  return <View style={{ gap: 8 }}>
    <Text style={text}>Peak feels like: {format(result.heat, '°C')}</Text>
    <Text style={text}>Peak hourly rain: {format(result.rain, 'mm')}</Text>
    <Text style={text}>Historical weather estimates from Open-Meteo for the selected district, not personal exposure. Air quality and UV are not included.</Text>
  </View>;
}
