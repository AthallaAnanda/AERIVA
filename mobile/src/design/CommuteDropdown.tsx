import { useState } from 'react';
import { Picker } from '@react-native-picker/picker';
import { StyleSheet, View } from 'react-native';

const times = Array.from({ length: 96 }, (_, i) =>
  `${String(Math.floor(i / 4)).padStart(2, '0')}:${String(i % 4 * 15).padStart(2, '0')}`);

export function commuteOptions(current: string) {
  return ['', ...(current && !times.includes(current) ? [...times, current].sort() : times)];
}

export const commuteOptionLabel = (time: string) => time || 'Not set';

export function CommuteDropdown({ label, time, onChange }: {
  label: string; time: string; onChange: (value: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  return <View style={[StyleSheet.absoluteFill, { borderRadius: 11 }, focused && { borderWidth: 2, borderColor: '#F5F5F7' }]}>
    <Picker mode="dropdown" accessibilityLabel={label} selectedValue={time} onValueChange={onChange}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={{ width: '100%', height: '100%', opacity: 0 }}>
      {commuteOptions(time).map(value => <Picker.Item key={value} label={commuteOptionLabel(value)} value={value} />)}
    </Picker>
  </View>;
}
