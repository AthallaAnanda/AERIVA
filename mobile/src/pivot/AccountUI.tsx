import { useState } from 'react';
import type { ComponentProps, PropsWithChildren } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ChevronLeft, Eye, EyeOff, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './PivotUI';

const controlBorder = '#8B8B8B';
const selected = '#FFF4C2';
const welcomeRunner = require('../../assets/welcome-runner.jpg');

export function AccountScreen({ title, subtitle, back, close, children }: PropsWithChildren<{
  title?: string; subtitle?: string; back?: () => void; close?: boolean;
}>) {
  const { top, bottom } = useSafeAreaInsets();
  return <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={[s.content, !title && s.landing,
      { paddingTop: title ? Math.max(top, 12) : 0, paddingBottom: Math.max(bottom, 24) }]}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
      {title && <>
        <View style={s.toolbar}>
          {back && <Pressable accessibilityRole="button" accessibilityLabel={close ? 'Close' : 'Go back'} onPress={back}
            style={[s.navHit, close && s.close]}>
            <View style={s.navIcon}>{close ? <X size={16} color={colors.ink} /> : <ChevronLeft size={17} color={colors.ink} />}</View>
          </Pressable>}
        </View>
        <View style={s.heading}>
          <Text accessibilityRole="header" style={s.title}>{title}</Text>
          {subtitle && <Text style={s.body}>{subtitle}</Text>}
        </View>
      </>}
      {children}
    </ScrollView>
  </KeyboardAvoidingView>;
}

export function AccountWelcome({ signUp, signIn }: { signUp: () => void; signIn: () => void }) {
  const { top } = useSafeAreaInsets();
  return <AccountScreen>
    <View style={s.hero}>
      <View style={s.backdrop}>
        <Image source={welcomeRunner} style={s.image} resizeMode="cover" accessible={false} />
        <View style={s.tint} />
      </View>
      <Text accessibilityRole="header" style={[s.wordmark, { marginTop: Math.max(top, 12) + 16 }]}>AERIVA</Text>
    </View>
    <View style={s.welcomeContent}>
      <Text style={s.tagline}>Plan around the weather. Record your activities and see how they went.</Text>
      <AccountButton label="Sign up" onPress={signUp} />
      <AccountButton label="Log in" variant="link" onPress={signIn} />
    </View>
  </AccountScreen>;
}

export function AccountButton({ label, onPress, variant = 'primary', disabled }: {
  label: string; onPress: () => void; variant?: 'primary' | 'outline' | 'link'; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled}
    onPress={onPress} style={({ pressed }) => [s.button, variant === 'primary' && s.primary, variant === 'outline' && s.outline,
      (pressed || disabled) && s.pressed]}>
    <Text style={[s.buttonText, variant === 'link' && s.link]}>{label}</Text>
  </Pressable>;
}

export function AccountField({ label, password, secureTextEntry, ...props }: ComponentProps<typeof TextInput> & { label: string; password?: boolean }) {
  const [revealed, setRevealed] = useState(false);
  const Icon = revealed ? EyeOff : Eye;
  return <View style={s.field}>
    <Text style={s.fieldLabel}>{label}</Text>
    <View>
      <TextInput {...props} accessibilityLabel={label} secureTextEntry={password ? !revealed : secureTextEntry}
        placeholderTextColor={colors.muted} style={[s.input, password && s.passwordInput]} />
      {password && <Pressable accessibilityRole="button" accessibilityLabel={`${revealed ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
        onPress={() => setRevealed(!revealed)} style={s.reveal}><Icon size={19} color={colors.muted} /></Pressable>}
    </View>
  </View>;
}

export function AccountMessage({ children, error }: PropsWithChildren<{ error?: boolean }>) {
  return <Text accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion="polite"
    style={[s.message, error && s.error]}>{children}</Text>;
}

export function VerificationCode({ value, change, submit, editable }: {
  value: string; change: (text: string) => void; submit: () => void; editable: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return <View style={s.code}>
    <View aria-hidden pointerEvents="none" style={s.cells}>
      {Array.from({ length: 6 }, (_, index) => <View key={index}
        style={[s.cell, focused && index === Math.min(value.length, 5) && s.focused]}>
        <Text style={s.digit}>{value[index] ?? ''}</Text>
      </View>)}
    </View>
    <TextInput accessibilityLabel="Verification code" value={value} editable={editable}
      onChangeText={text => change(text.replace(/\D/g, '').slice(0, 6))} onSubmitEditing={submit}
      keyboardType="number-pad" autoComplete="one-time-code" returnKeyType="done" onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)} selectionColor="transparent" caretHidden style={s.codeInput} />
  </View>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  content: { flexGrow: 1, paddingHorizontal: 24, gap: 14 },
  landing: { paddingHorizontal: 0, gap: 0 },
  toolbar: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  navHit: { width: 44, height: 44, marginLeft: -7, justifyContent: 'center', alignItems: 'center' },
  close: { marginLeft: 'auto', marginRight: -7 },
  navIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surface, justifyContent: 'center', alignItems: 'center' },
  heading: { gap: 9, marginBottom: 8 },
  title: { color: colors.ink, fontSize: 27, lineHeight: 32, fontWeight: '800', letterSpacing: -0.4 },
  body: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  field: { gap: 6 },
  fieldLabel: { color: colors.ink, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  input: { minHeight: 48, borderWidth: 1, borderColor: controlBorder, borderRadius: 8, color: colors.ink,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, backgroundColor: colors.canvas },
  passwordInput: { paddingRight: 48 },
  reveal: { position: 'absolute', right: 1, top: 0, bottom: 0, width: 44, justifyContent: 'center', alignItems: 'center' },
  button: { minHeight: 46, borderRadius: 999, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  primary: { backgroundColor: colors.yellow },
  outline: { borderWidth: 1, borderColor: controlBorder },
  buttonText: { color: colors.ink, fontSize: 15, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  link: { color: colors.amber },
  pressed: { opacity: 0.72 },
  message: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: colors.danger },
  code: { position: 'relative', direction: 'ltr' },
  cells: { flexDirection: 'row', gap: 8 },
  cell: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 8, borderColor: controlBorder, alignItems: 'center', justifyContent: 'center' },
  focused: { borderColor: colors.amber, borderWidth: 2, backgroundColor: selected },
  digit: { color: colors.ink, fontSize: 18, lineHeight: 23, fontWeight: '700' },
  codeInput: { ...StyleSheet.absoluteFill, color: 'transparent', fontSize: 16, borderWidth: 0, padding: 0 },
  hero: { flexGrow: 1, minHeight: 360, alignItems: 'center', justifyContent: 'flex-start' },
  backdrop: { ...StyleSheet.absoluteFill, overflow: 'hidden', backgroundColor: selected },
  image: { width: '100%', height: '100%' },
  tint: { ...StyleSheet.absoluteFill, backgroundColor: selected, opacity: 0.14 },
  wordmark: { color: colors.ink, fontSize: 39, lineHeight: 47, fontWeight: '900', letterSpacing: 3 },
  welcomeContent: { paddingHorizontal: 24, paddingTop: 22, gap: 10 },
  tagline: { color: colors.ink, fontSize: 18, lineHeight: 25, textAlign: 'center', marginBottom: 10 },
});
