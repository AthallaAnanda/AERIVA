import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, ChevronRight, Play } from 'lucide-react-native';
import { StravaActivityIcon, StravaHomeIcon, StravaMapsIcon, StravaProfileIcon } from './StravaIcons';

export const colors = {
  canvas: '#FFFFFF', surface: '#F5F5F5', ink: '#111111', muted: '#565656', line: '#DEDEDE',
  yellow: '#F8DE57', orange: '#FE9836', warm: '#FFF4D9', amber: '#755400', danger: '#A82636', dark: '#1D1D1D',
  selected: '#FFF4C2', good: '#256039', translucent: 'rgba(255,255,255,0.97)',
};

export type Tab = 'Home' | 'Explore' | 'Activity' | 'Profile';
const icons = { Home: StravaHomeIcon, Explore: StravaMapsIcon, Activity: StravaActivityIcon, Profile: StravaProfileIcon };

export function Dock({ tab, select, record }: { tab: Tab; select: (tab: Tab) => void; record: () => void }) {
  const insets = useSafeAreaInsets();
  return <View pointerEvents="box-none" style={[styles.dock, { bottom: Math.max(insets.bottom, 14) + 8 }]}>
    <View style={styles.capsule}>{(['Home', 'Explore', 'spacer', 'Activity', 'Profile'] as const).map(item => {
      if (item === 'spacer') return <View key={item} style={{ flex: 1 }} />;
      const Icon = icons[item], selected = tab === item;
      return <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected }}
        onPress={() => select(item)} style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
        <Icon size={20} color={selected ? colors.ink : colors.muted} filled={selected} />
        <Text style={[styles.tabLabel, selected && styles.tabActive]}>{item}</Text>
      </Pressable>;
    })}</View>
    <Pressable accessibilityRole="button" accessibilityLabel="Prepare to record an activity"
      onPress={record} style={({ pressed }) => [styles.record, pressed && styles.pressed]}>
      <View style={styles.play}><Play style={{ transform: [{ translateX: 1.5 }] }} size={22} fill={colors.ink} color={colors.ink} strokeWidth={1.5} /></View>
      <Text style={[styles.tabLabel, styles.tabActive]}>Record</Text>
    </Pressable>
  </View>;
}

export function Label({ children, small, muted, light }: { children: ReactNode; small?: boolean; muted?: boolean; light?: boolean }) {
  return <Text style={[styles.label, muted && styles.muted, small && styles.small, light && styles.light]}>{children}</Text>;
}

export function Button({ children, onPress, secondary, danger, disabled }: {
  children: string; onPress: () => void; secondary?: boolean; danger?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondary, danger && styles.danger, (pressed || disabled) && styles.pressed]}>
    <Text style={[styles.buttonText, danger && styles.dangerText]}>{children}</Text>
  </Pressable>;
}

export function Row({ title, subtitle, onPress }: { title: string; subtitle?: string; onPress?: () => void }) {
  const copy = <><View style={{ flex: 1, gap: 3 }}><Label>{title}</Label>
    {!!subtitle && <Label muted small>{subtitle}</Label>}</View>
    {onPress && <ChevronRight size={16} color={colors.muted} />}</>;
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
    style={({ pressed }) => [styles.row, pressed && styles.pressed]}>{copy}</Pressable> : <View style={styles.row}>{copy}</View>;
}

export function Page({ title, subtitle, back, tab, children }: {
  title: string; subtitle?: string; back?: () => void; tab?: boolean; children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return <ScrollView keyboardShouldPersistTaps="handled" style={styles.page}
    contentContainerStyle={[styles.pageContent, { paddingTop: Math.max(insets.top, 16) + 10, paddingBottom: Math.max(insets.bottom, 16) + (tab ? 108 : 20) }]}>
    <View style={styles.heading}>
      {back && <Pressable style={styles.icon} accessibilityRole="button" accessibilityLabel="Go back" onPress={back}>
        <ArrowLeft size={21} color={colors.ink} /></Pressable>}
      <View style={{ flex: 1 }}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {!!subtitle && <Label muted small>{subtitle}</Label>}
      </View>
    </View>
    {children}
  </ScrollView>;
}

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas },
  pageContent: { paddingHorizontal: 20, gap: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: colors.ink, fontSize: 24, fontFamily: 'Inter_700Bold', letterSpacing: -0.65 },
  label: { fontSize: 15, color: colors.ink, fontFamily: 'Inter_400Regular' },
  muted: { color: colors.muted }, small: { fontSize: 12 }, light: { color: colors.canvas },
  row: { minHeight: 52, paddingVertical: 10, gap: 12, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  button: { minHeight: 48, paddingHorizontal: 15, paddingVertical: 10, borderRadius: 28, backgroundColor: colors.yellow, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 14, color: colors.ink, fontFamily: 'Inter_700Bold', textAlign: 'center' },
  secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  danger: { backgroundColor: '#FDEEEF' }, dangerText: { color: colors.danger },
  pressed: { opacity: 0.65 },
  icon: { width: 44, height: 44, borderRadius: 18, backgroundColor: colors.canvas, alignItems: 'center', justifyContent: 'center' },
  dock: { position: 'absolute', left: 16, right: 16, height: 74, justifyContent: 'flex-end', alignItems: 'center' },
  capsule: { width: '100%', height: 60, borderRadius: 30, paddingVertical: 3, backgroundColor: colors.translucent,
    flexDirection: 'row', alignItems: 'center', shadowColor: colors.ink, shadowOpacity: 0.12,
    shadowOffset: { width: 0, height: 8 }, shadowRadius: 16, elevation: 6 },
  tab: { flex: 1, minWidth: 0, minHeight: 48, gap: 4, paddingHorizontal: 2, paddingBottom: 6, justifyContent: 'flex-end', alignItems: 'center' },
  tabLabel: { fontSize: 10, color: colors.muted, textAlign: 'center', fontFamily: 'Inter_400Regular' },
  tabActive: { color: colors.ink, fontFamily: 'Inter_700Bold' },
  record: { position: 'absolute', top: 0, bottom: 12, width: '20%', minWidth: 48, alignItems: 'center', justifyContent: 'space-between' },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.yellow, alignItems: 'center', justifyContent: 'center',
    shadowColor: colors.ink, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.14, shadowRadius: 6, elevation: 5 },
});
