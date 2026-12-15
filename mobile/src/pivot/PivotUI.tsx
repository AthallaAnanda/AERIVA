import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Check, ChevronRight, Play } from 'lucide-react-native';
import { StravaActivityIcon, StravaHomeIcon, StravaMapsIcon, StravaProfileIcon } from './StravaIcons';

export const colors = {
  canvas: '#FFFFFF', surface: '#F5F5F5', ink: '#111111', muted: '#565656', line: '#DEDEDE',
  yellow: '#F8DE57', orange: '#FE9836', warm: '#FFF4D9', amber: '#755400', danger: '#A82636', dark: '#1D1D1D',
  selected: '#FFF4C2', good: '#256039', translucent: 'rgba(255,255,255,0.97)',
  controlBorder: '#8B8B8B', dangerBg: '#FDEEEF',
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

export function LoadingLabel({ children, light }: { children: string; light?: boolean }) {
  return <View style={styles.loadingStatus}>
    <ActivityIndicator size="small" color={light ? colors.canvas : colors.ink}
      accessible={false} importantForAccessibility="no" />
    <Text accessibilityLiveRegion="polite"
      style={[styles.label, styles.small, light ? styles.light : styles.muted]}>{children}</Text>
  </View>;
}

export function Button({ children, onPress, secondary, danger, disabled, accessibilityLabel }: {
  children: string; onPress: () => void; secondary?: boolean; danger?: boolean; disabled?: boolean; accessibilityLabel?: string;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondary, danger && styles.danger, (pressed || disabled) && styles.pressed]}>
    <Text style={[styles.buttonText, danger && styles.dangerText]}>{children}</Text>
  </Pressable>;
}

export function Row({ title, subtitle, onPress, selected, accessibilityLabel = title }: {
  title: string; subtitle?: string; onPress?: () => void; selected?: boolean; accessibilityLabel?: string;
}) {
  const copy = <><View style={styles.rowCopy}><Text style={styles.flowLabel}>{title}</Text>
    {!!subtitle && <Text style={styles.flowBody}>{subtitle}</Text>}</View>
    {selected ? <Check size={18} color={colors.ink} /> : onPress && selected === undefined && <ChevronRight size={18} color={colors.muted} />}</>;
  return onPress ? <Pressable accessibilityRole={selected === undefined ? 'button' : 'radio'} accessibilityLabel={accessibilityLabel}
    accessibilityHint={subtitle} aria-checked={selected} accessibilityState={selected === undefined ? undefined : { checked: selected }} onPress={onPress}
    style={({ pressed }) => [styles.row, selected && styles.selected, pressed && styles.pressed]}>{copy}</Pressable> : <View style={styles.row}>{copy}</View>;
}

export function Field({ label, style, ...input }: ComponentProps<typeof TextInput> & { label: string }) {
  return <View style={styles.field}><Text style={styles.flowLabel}>{label}</Text>
    <TextInput {...input} accessibilityLabel={label} placeholderTextColor={colors.muted} style={[styles.input, style]} /></View>;
}

export function Note({ children, error }: { children: ReactNode; error?: boolean }) {
  return <Text accessibilityLiveRegion="polite" accessibilityRole={error ? 'alert' : undefined}
    style={[styles.note, error && styles.errorNote]}>{children}</Text>;
}

export function Page({ title, subtitle, back, backLabel = 'Go back', inlineHeader, children }: {
  title: string; subtitle?: string; back?: () => void; backLabel?: string; inlineHeader?: boolean; children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.pageContent, { paddingTop: Math.max(insets.top, 12) + 10, paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
      <View style={inlineHeader ? styles.inlineHeader : styles.stackedHeader}>
        {back && <Pressable style={({ pressed }) => [styles.icon, pressed && styles.pressed]}
          accessibilityRole="button" accessibilityLabel={backLabel} onPress={back}>
          <ArrowLeft size={20} color={colors.ink} strokeWidth={2} absoluteStrokeWidth /></Pressable>}
        <View style={[styles.heading, inlineHeader && { flex: 1 }]}>
          <Text accessibilityRole="header" style={inlineHeader ? styles.title : styles.flowTitle}>{title}</Text>
          {!!subtitle && <Text style={styles.flowBody}>{subtitle}</Text>}
        </View>
      </View>
      {children}
    </ScrollView>
  </KeyboardAvoidingView>;
}

export const styles = StyleSheet.create({
  loadingStatus: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  page: { flex: 1, backgroundColor: colors.canvas },
  pageContent: { paddingHorizontal: 20, gap: 12 },
  stackedHeader: { gap: 12 },
  inlineHeader: { gap: 12, flexDirection: 'row', alignItems: 'center' },
  heading: { gap: 4, marginBottom: 4 },
  title: { color: colors.ink, fontSize: 24, fontFamily: 'Inter_700Bold', letterSpacing: -0.65 },
  flowTitle: { color: colors.ink, fontSize: 30, fontFamily: 'Inter_900Black', letterSpacing: -0.75 },
  flowBody: { color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  flowLabel: { color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontSize: 14, flexShrink: 1 },
  field: { gap: 5 },
  input: { minHeight: 46, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1,
    borderColor: colors.controlBorder, color: colors.ink, fontSize: 16, backgroundColor: colors.canvas },
  note: { color: colors.muted, backgroundColor: colors.surface, borderRadius: 12, padding: 11, fontSize: 13, lineHeight: 19 },
  errorNote: { color: colors.danger, backgroundColor: colors.dangerBg },
  label: { fontSize: 15, color: colors.ink, fontFamily: 'Inter_400Regular' },
  muted: { color: colors.muted }, small: { fontSize: 12 }, light: { color: colors.canvas },
  row: { minHeight: 50, padding: 11, gap: 10, flexDirection: 'row', alignItems: 'center', borderRadius: 16, backgroundColor: colors.surface },
  rowCopy: { flex: 1, gap: 3 },
  selected: { backgroundColor: colors.selected },
  button: { minHeight: 48, paddingHorizontal: 15, paddingVertical: 10, borderRadius: 28, backgroundColor: colors.yellow, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 14, color: colors.ink, fontFamily: 'Inter_700Bold', textAlign: 'center' },
  secondary: { backgroundColor: colors.surface },
  danger: { backgroundColor: colors.dangerBg }, dangerText: { color: colors.danger },
  pressed: { opacity: 0.65 },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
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
