import { useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { ChevronLeft, Lock } from 'lucide-react-native';
import { StatusBar } from 'expo-status-bar';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { referenceAreas } from '../ApiService';
import type { Factor } from '../domain';
import { AccountButton, AccountField, AccountScreen } from './AccountUI';
import { colors } from './PivotUI';
import { sports } from './recordingModel';
import type { Sport } from './recordingModel';

const priorityOptions = [
  ['air', 'Air quality', 'Check the expected air quality outdoors.'],
  ['heat', 'Feels like', 'Check how warm it may feel outdoors.'],
  ['uv', 'UV index', 'Check expected UV exposure.'],
  ['rain', 'Rain', 'See the chance of rain before heading out.'],
] as const;
const toggle = <T,>(items: T[], value: T) => items.includes(value) ? items.filter(item => item !== value) : [...items, value];
export type SetupPreferences = { area: string; priorities: Factor[]; favorites: Sport[]; reminders: boolean };

function Option({ title, detail, checked, select, single }: {
  title: string; detail?: string; checked: boolean; select: () => void; single?: boolean;
}) {
  return <Pressable accessibilityRole={single ? 'radio' : 'checkbox'} accessibilityLabel={title} accessibilityState={{ checked }}
    onPress={select} style={({ pressed }) => [s.option, checked && s.dark, pressed && { opacity: 0.7 }]}>
    <Text style={[s.optionTitle, checked && s.inverse]}>{title}</Text>
    {detail && <Text style={[s.subtitle, checked && s.darkText]}>{detail}</Text>}
  </Pressable>;
}

function Areas({ selection, select }: { selection: string; select: (area: string) => void }) {
  const [search, setSearch] = useState('');
  const matches = Object.keys(referenceAreas).filter(area => area.toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <AccountField label="Search cities or districts" placeholder="Search cities or districts" value={search} onChangeText={setSearch} autoCorrect={false} />
    <View accessibilityRole="radiogroup" accessibilityLabel="Forecast areas" style={s.options}>
      {matches.map(area => <Option key={area} title={area} checked={selection === area} select={() => select(area)} single />)}
      {!matches.length && <Text accessibilityLiveRegion="polite" style={s.subtitle}>No matching areas. Try a different search.</Text>}
    </View>
  </>;
}

export function ForecastAreaScreen({ current, select, back }: { current: string; select: (area: string) => void; back: () => void }) {
  const [area, setArea] = useState(current);
  return <AccountScreen title="Where do you want to check conditions?"
    subtitle="Choose a forecast area. This does not give AERIVA access to GPS." back={back}>
    <Areas selection={area} select={setArea} />
    <AccountButton label={area === current ? 'Keep current area' : `Use ${area}`} onPress={() => {
      if (area === current) back(); else select(area);
    }} />
  </AccountScreen>;
}

export function OnboardingScreen({ name, initialArea, cancel, finish }: {
  name: string; initialArea: string; cancel: () => void; finish: (preferences: SetupPreferences) => void;
}) {
  const [step, setStep] = useState(1);
  const [area, setArea] = useState(initialArea);
  const [priorities, setPriorities] = useState<Factor[]>([]);
  const [favorites, setFavorites] = useState<Sport[]>([]);
  const [reminders, setReminders] = useState(false);
  const insets = useSafeAreaInsets();
  const done = step === 5;
  const titles = ['Where do you want to check conditions?', 'Which conditions matter to you?', 'Which sports do you do most?',
    'Your activities are private by default', `Welcome, ${name.trim().split(/\s+/)[0] || 'athlete'}!`];
  const subtitles = ['Choose a forecast area. This does not give AERIVA access to GPS.', 'Choose as many as you like.',
    'Choose the activities you like to record.', 'Your routes and check-ins stay private unless you choose to share.',
    "You're ready to plan and record with AERIVA."];
  const summary = [
    ['Forecast area', area],
    ['Forecast priorities', priorityOptions.filter(item => priorities.includes(item[0])).map(item => item[1]).join(', ') || 'Not selected'],
    ['Favorite sports', favorites.join(', ') || 'Not selected'],
    ['Activity privacy', 'Only you · Account sync off'],
  ];
  return <KeyboardAvoidingView style={[s.root, done && s.dark]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <StatusBar style={done ? 'light' : 'dark'} />
    <View style={[s.toolbar, { paddingTop: Math.max(insets.top, 10) }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={s.back} onPress={() => {
        Keyboard.dismiss();
        if (step === 1) cancel(); else setStep(step - 1);
      }}><ChevronLeft size={24} color={done ? colors.canvas : colors.ink} /></Pressable>
      <Text accessibilityLiveRegion="polite" style={[s.step, done && s.darkText]}>{step} of 5</Text>
      {(step === 2 || step === 3) && <Pressable accessibilityRole="button" style={s.skip} onPress={() => {
        if (step === 2) setPriorities([]); else setFavorites([]);
        setStep(step + 1);
      }}><Text style={s.optionTitle}>Skip</Text></Pressable>}
    </View>
    <ScrollView key={step} style={s.scroll} contentContainerStyle={[s.content, step === 4 && s.centered, done && s.end]}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {step === 4 && <View aria-hidden style={{ alignItems: 'center' }}><Lock size={26} color={colors.ink} /></View>}
      {done && <View aria-hidden style={s.completion}>
        <Svg width="100%" height="100%" viewBox="0 0 344 240" preserveAspectRatio="xMidYMid slice">
          <Path d="M-30 70C28 87 59 28 103 34s56 58 103 45S285 3 379 41 M-30 112C28 129 59 70 103 76s56 58 103 45 79-76 173-38 M-30 154C28 171 59 112 103 118s56 58 103 45 79-76 173-38 M-30 196C28 213 59 154 103 160s56 58 103 45 79-76 173-38"
            fill="none" stroke={colors.muted} />
          <Path d="M35 175C76 160 66 119 112 114s55 33 89 17c39-18 48-63 102-66" fill="none" stroke={colors.yellow} strokeWidth="4" strokeLinecap="round" />
          <Circle cx="35" cy="175" r="5" fill={colors.yellow} /><Circle cx="303" cy="65" r="7" fill={colors.ink} stroke={colors.yellow} strokeWidth="3" />
        </Svg>
      </View>}
      <View style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={[s.title, step === 4 && s.centerText, done && s.inverse]}>{titles[step - 1]}</Text>
        <Text style={[s.subtitle, step === 4 && s.centerText, done && s.darkText]}>{subtitles[step - 1]}</Text>
      </View>
      {step === 1 && <Areas selection={area} select={setArea} />}
      {step === 2 && <View style={s.options}>{priorityOptions.map(([id, title, detail]) =>
        <Option key={id} title={title} detail={priorities.includes(id) ? detail : undefined}
          checked={priorities.includes(id)} select={() => setPriorities(items => toggle(items, id))} />)}</View>}
      {step === 3 && <View style={s.options}>{sports.map(sport =>
        <Option key={sport} title={sport} checked={favorites.includes(sport)} select={() => setFavorites(items => toggle(items, sport))} />)}</View>}
      {step === 4 && <>
        <View aria-hidden style={s.diagram}>
          <Svg width="100%" height="100%" viewBox="0 0 344 148" preserveAspectRatio="xMidYMid slice">
            <Rect width="344" height="148" fill="#EBEBEB" /><Rect x="179" y="0" width="46" height="76" fill="#EAF4EC" />
            <Path d="M0 32H344 M0 77H344 M0 119H344 M28 0V148 M60 0V148 M109 0V148 M153 0V148 M179 0V148 M225 0V148 M271 0V148 M314 0V148"
              stroke={colors.canvas} strokeWidth="2" />
            <Path d="M-8 44H58L91 77H132L166 111H316" fill="none" stroke="#8B8B8B" strokeWidth="6" strokeLinecap="round" strokeDasharray="2 10" />
            <Path d="M61 47L91 77H132L166 111H245" fill="none" stroke={colors.amber} strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
            <Circle cx="61" cy="47" r="6" fill={colors.yellow} stroke={colors.amber} strokeWidth="2" />
            <Circle cx="245" cy="111" r="6" fill={colors.yellow} stroke={colors.amber} strokeWidth="2" />
          </Svg>
        </View>
        <Text style={[s.subtitle, s.centerText]}>Account sync is off. Sharing requires a separate choice.</Text>
        <View style={s.reminder}>
          <View style={{ flex: 1, gap: 4 }}><Text style={s.optionTitle}>Prefer activity reminders</Text>
            <Text style={s.subtitle}>Saves a preference. No notifications are enabled here.</Text></View>
          <Switch accessibilityLabel="Prefer activity reminders" value={reminders} onValueChange={setReminders} />
        </View>
      </>}
      {done && <View style={s.options}>{summary.map(([label, value]) => <View key={label} style={s.summary}>
        <Text style={s.darkText}>{label}</Text><Text style={[s.optionTitle, s.inverse]}>{value}</Text>
      </View>)}</View>}
    </ScrollView>
    <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 24) }]}>
      <AccountButton label={step === 1 ? `Use ${area}` : step === 4 ? 'Continue with these settings' : done ? 'Open Home' : 'Continue'}
        onPress={() => { Keyboard.dismiss(); if (done) finish({ area, priorities, favorites, reminders }); else setStep(step + 1); }} />
    </View>
  </KeyboardAvoidingView>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  scroll: { flex: 1 },
  dark: { backgroundColor: colors.ink },
  inverse: { color: colors.canvas },
  darkText: { color: '#EBEBEB' },
  toolbar: { alignItems: 'center', justifyContent: 'center', minHeight: 54 },
  back: { position: 'absolute', left: 8, bottom: 0, minWidth: 48, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  skip: { position: 'absolute', right: 14, bottom: 0, minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  step: { color: colors.muted, fontSize: 12, paddingVertical: 12, fontWeight: '600' },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 18, paddingBottom: 16, gap: 18 },
  centered: { justifyContent: 'center' },
  end: { justifyContent: 'flex-end' },
  title: { color: colors.ink, fontSize: 27, lineHeight: 32, letterSpacing: -0.45, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  centerText: { textAlign: 'center' },
  options: { gap: 10 },
  option: { minHeight: 56, justifyContent: 'center', borderRadius: 10, backgroundColor: colors.surface, paddingHorizontal: 20, paddingVertical: 14, gap: 4 },
  optionTitle: { color: colors.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  footer: { paddingHorizontal: 24, paddingTop: 8 },
  diagram: { width: '100%', height: 148, borderRadius: 10, overflow: 'hidden' },
  completion: { width: '100%', minHeight: 112, flexBasis: 112, flexGrow: 1 },
  summary: { gap: 3, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#8B8B8B' },
  reminder: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
