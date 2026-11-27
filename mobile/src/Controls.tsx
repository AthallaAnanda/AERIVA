import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { Check, ChevronRight } from 'lucide-react-native';
import { color, ui } from './ui';

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={{ gap: 5 }}>
    <Text style={ui.label}>{label}</Text>
    <TextInput {...props} accessibilityLabel={label} placeholderTextColor={color.muted} style={[ui.input, props.style]} />
  </View>;
}
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return <View style={{ gap: 10 }}>
    <Text accessibilityRole="header" style={ui.heading}>{title}</Text>
    {children}
  </View>;
}
export function Row({ title, description, onPress }: { title: string; description?: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [
    ui.between, s.row, pressed && s.pressed,
  ]}>
    <View style={ui.grow}>
      <Text style={s.label}>{title}</Text>
      {Boolean(description) && <Text style={ui.small}>{description}</Text>}
    </View>
    <ChevronRight size={18} color={color.accent} />
  </Pressable>;
}
export function Choice({ title, checked, onPress, multiple = false, artwork }: {
  title: string; checked: boolean; onPress: () => void; multiple?: boolean; artwork?: ReactNode;
}) {
  return <Pressable accessibilityRole={multiple ? 'checkbox' : 'radio'} accessibilityState={{ checked }} onPress={onPress} style={({ pressed }) => [
    ui.between, s.row, checked && s.checked, pressed && { opacity: 0.75 },
  ]}>
    {artwork}
    <Text style={[s.label, ui.grow]}>{title}</Text>
    <View aria-hidden style={[s.mark, checked && s.markOn]}>
      {checked && <Check size={14} color={color.white} />}
    </View>
  </Pressable>;
}
export function Message({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <Text accessibilityLiveRegion="polite" style={[ui.body, error && { color: color.error }]}>{children}</Text>;
}
const s = StyleSheet.create({
  row: { minHeight: 52, borderRadius: 15, paddingHorizontal: 15, paddingVertical: 11, backgroundColor: color.bg, borderWidth: 1, borderColor: color.line },
  pressed: { backgroundColor: color.pale },
  checked: { backgroundColor: color.pale, borderColor: color.accent },
  label: { color: color.ink, fontSize: 16, fontWeight: '600' },
  mark: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: color.muted, alignItems: 'center', justifyContent: 'center' },
  markOn: { backgroundColor: color.accent, borderColor: color.accent },
});
