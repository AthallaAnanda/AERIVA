import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

export const color = {
  bg: '#000000', white: '#000000', ink: '#FFFFFF', muted: '#A1A1A6', line: '#38383A',
  accent: '#F5F5F7', pale: '#2C2C2E', peach: '#1C1C1E', lilac: '#1C1C1E',
  mint: '#1C1C1E', error: '#FF6482',
};

export const ui = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.bg },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32, gap: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  grow: { flex: 1 },
  label: { color: color.muted, fontSize: 13, fontWeight: '600' },
  wordmark: { color: color.accent, fontSize: 15, fontWeight: '700' },
  title: { color: color.ink, fontSize: 34, fontWeight: '700', letterSpacing: -0.7 },
  heading: { color: color.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.35 },
  body: { color: color.muted, fontSize: 15, lineHeight: 22 },
  small: { color: color.muted, fontSize: 13, lineHeight: 18 },
  card: { padding: 16, backgroundColor: color.peach, borderColor: color.line, borderWidth: 1, borderRadius: 20, gap: 10 },
  group: { backgroundColor: color.bg, borderRadius: 16, overflow: 'hidden' },
  groupDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  input: { minHeight: 50, paddingHorizontal: 14, backgroundColor: color.peach, borderWidth: 1, borderColor: color.line, borderRadius: 12, fontSize: 17, color: color.ink },
  button: { minHeight: 50, borderRadius: 27, paddingHorizontal: 17, paddingVertical: 12, backgroundColor: color.accent, justifyContent: 'center' },
});

export function Page({ children, standalone = false, top = false, contentStyle, backgroundColor }: {
  children: ReactNode; standalone?: boolean; top?: boolean; contentStyle?: StyleProp<ViewStyle>; backgroundColor?: string;
}) {
  return (
    <SafeAreaView edges={standalone ? ['top', 'left', 'right', 'bottom'] : top ? ['top', 'left', 'right'] : ['left', 'right', 'bottom']} style={[ui.safe, backgroundColor && { backgroundColor }]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[ui.content, contentStyle]}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Brand() {
  return <Text style={ui.wordmark}>AERIVA</Text>;
}

export function Title({ label, title, description }: { label?: string; title: string; description?: string }) {
  return (
    <View style={{ gap: 5 }}>
      {Boolean(label) && <Text style={ui.label}>{label}</Text>}
      <Text accessibilityRole="header" style={ui.title}>{title}</Text>
      {Boolean(description) && <Text style={ui.body}>{description}</Text>}
    </View>
  );
}

export function Action({ label, onPress, secondary = false }: { label: string; onPress: () => void; secondary?: boolean }) {
  const foreground = secondary ? color.ink : color.bg;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [
      ui.button, secondary && { backgroundColor: color.pale }, pressed && { opacity: 0.8 },
    ]}>
      <Text style={{ color: foreground, fontSize: 17, fontWeight: '700', textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );
}

export function Landscape() {
  return (
    <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 170 130" preserveAspectRatio="xMidYMid meet">
        <Circle cx="104" cy="62" r="43" fill="#F69A52" />
        <Path d="M21 47h31M32 38h13M132 24h23M143 15h8" stroke="#FFFBEE" strokeWidth="4" strokeLinecap="round" />
        <Path d="M9 115C33 90 49 74 68 83c15 7 25 16 36 12 13-5 23-17 38-15 12 2 20 16 24 35Z" fill="#7B9B77" />
        <Path d="M36 115c15-9 31-12 45-11 14 2 28 4 41 0 15-4 26-10 39-9l5 20Z" fill="#3D6657" />
        <Path d="M77 52c5-4 10-4 15 0m7 0c5-4 10-4 15 0" stroke="#82402C" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        <Path d="M119 74h33a6 6 0 0 0 0-12h-3a9 9 0 0 0-17-2h-8a7 7 0 0 0-5 14" fill="#FFF6E8" />
      </Svg>
    </View>
  );
}
