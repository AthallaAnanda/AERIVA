import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Text, View } from 'react-native';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { validateSignIn } from '../ApiService';
import { defaults, dayTime, sessionError } from '../domain';
import type { Activity } from '../ApiService';
import { useLocalProfile } from '../local';
import { NativeNode, PenScreen, descendants, nodeText, screens } from './PenNative';
import type { BindNode, NodeBinding, PenNode } from './PenNative';

const Stack = createNativeStackNavigator<Record<string, undefined>>();
type Navigation = NativeStackNavigationProp<Record<string, undefined>>;
type Insets = ReturnType<typeof useSafeAreaInsets>;
function DesignRoute({ id, navigation, render }: { id: string; navigation: Navigation; render: (id: string, navigation: Navigation, insets: Insets) => React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return render(id, navigation, insets);
}
const ids = {
  home: 'I4T1y', login: 'fnAuF', register: 'mhWiS', reset: 'CXrHS', intro: 'icT0O',
  location: 'QWlQn', sensitivity: 'wz7Ho', activities: 'lC6bS', commute: 'rTJVR', summary: 'MgaDT',
  upcoming: 'L0p0I5', logged: 'Hwy2r', plan: 'W0LVzV', log: 'Iclfq', detail: 'YbLpR',
  checkin: 'u4Bn5U', savedCheckin: 'rDWlB', insights: 'DmI6a', facilities: 'YHaku', discover: 'BIrEz', profile: 'KQ0mI',
};
const tabScreens: Record<string, string> = { 'Tab Home': ids.home, 'Tab Journal': ids.upcoming, 'Tab Facilities': ids.facilities, 'Tab Discover': ids.discover, 'Tab Profile': ids.profile };
const onboarding = [ids.intro, ids.location, ids.sensitivity, ids.activities, ids.commute, ids.summary];
const activityLabels: Record<string, Activity> = { Running: 'Lari', Cycling: 'Bersepeda', Walking: 'Jalan kaki', Commute: 'Perjalanan harian' };
const fonts = {
  SFProText400: require('../../assets/pen/SFPro-Text-400.ttf'), SFProText500: require('../../assets/pen/SFPro-Text-500.ttf'),
  SFProText600: require('../../assets/pen/SFPro-Text-600.ttf'), SFProText700: require('../../assets/pen/SFPro-Text-700.ttf'),
  SFProDisplay400: require('../../assets/pen/SFPro-Display-400.ttf'), SFProDisplay500: require('../../assets/pen/SFPro-Display-500.ttf'),
  SFProDisplay600: require('../../assets/pen/SFPro-Display-600.ttf'), SFProDisplay700: require('../../assets/pen/SFPro-Display-700.ttf'),
};
const textStyle = { fontFamily: 'SFProText400', color: '#A1A1A6', fontSize: 14 };
const fixtureDate = '2026-09-24';

function nativeNotice(title: string, message: string) {
  if (Platform.OS === 'web') globalThis.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

export default function DesignApp() {
  const [loaded, fontError] = useFonts(fonts);
  const local = useLocalProfile();
  const [email, setEmail] = useState('rani@aeriva.app');
  const [name, setName] = useState('Rani Prameswari');
  const [password, setPassword] = useState('Aeriva24');
  const [confirm, setConfirm] = useState('Aeriva24');
  const [visiblePassword, setVisiblePassword] = useState(false);
  const [error, setError] = useState('');
  const [area, setArea] = useState('Kebayoran Baru, Jakarta Selatan');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [topic, setTopic] = useState('All');
  const [selectedDay, setSelectedDay] = useState(24);
  const [selectedActivity, setSelectedActivity] = useState('Running');
  const [duration, setDuration] = useState(30);
  const [routineStart, setRoutineStart] = useState('07:00');
  const [selectedWindow, setSelectedWindow] = useState('10:30');
  const [customHour, setCustomHour] = useState('14');
  const [customMinute, setCustomMinute] = useState('15');
  const [logStart, setLogStart] = useState('11:04');
  const [logEnd, setLogEnd] = useState('11:32');
  const [logDate, setLogDate] = useState(fixtureDate);
  const [comfort, setComfort] = useState('Neutral');
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [clearedSessions, setClearedSessions] = useState(false);
  const [savedSessionId, setSavedSessionId] = useState<string>();
  const [savedPlan, setSavedPlan] = useState(false);
  const [calendarReturn, setCalendarReturn] = useState(ids.logged);
  const [areaReturn, setAreaReturn] = useState(ids.log);
  const [pickerReturn, setPickerReturn] = useState(ids.plan);
  const [viewReady, setViewReady] = useState(false);

  useEffect(() => {
    void AsyncStorage.getItem('aeriva:design-preferences:v1').then(saved => {
      if (saved) {
        const value = JSON.parse(saved);
        if (typeof value.area === 'string') setArea(value.area);
        if (value.checked && typeof value.checked === 'object') setChecked(value.checked);
      }
    }).catch(() => undefined).finally(() => setViewReady(true));
  }, []);
  useEffect(() => {
    if (viewReady) void AsyncStorage.setItem('aeriva:design-preferences:v1', JSON.stringify({ area, checked })).catch(() => undefined);
  }, [area, checked, viewReady]);

  const toggle = (key: string, initial = false) => setChecked(current => ({ ...current, [key]: !(current[key] ?? initial) }));
  function renderScreen(id: string, navigation: Navigation, insets: Insets) {
    const go = (target: string) => { setError(''); navigation.navigate(target); };
    const back = () => { setError(''); navigation.canGoBack() ? navigation.goBack() : go(local.email ? ids.home : ids.login); };
    const choose = (title: string, options: string[], pick: (value: string) => void) => {
      if (Platform.OS === 'web') {
        const result = globalThis.prompt(`${title}: ${options.join(' / ')}`, options[0]);
        if (result && options.includes(result)) pick(result);
      } else Alert.alert(title, undefined, [...options.map(value => ({ text: value, onPress: () => pick(value) })), { text: 'Cancel', style: 'cancel' }]);
    };
    const finishSetup = () => {
      local.update({ preferences: { ...defaults, city: area.includes('Bandung') ? 'Bandung' : 'Jakarta', activity: activityLabels[selectedActivity] ?? 'Lari', sensitivity: ['air', 'heat'] } });
      navigation.reset({ index: 0, routes: [{ name: ids.home }] });
    };
    const signIn = () => {
      const invalid = validateSignIn(email, password);
      if (invalid || (id === ids.register && (!name.trim() || confirm !== password))) {
        setError(invalid?.message ?? 'Enter your name and confirm your password.');
        return;
      }
      local.signIn(email.trim().toLowerCase(), name.trim());
      go(id === ids.register || !local.profile?.preferences ? ids.intro : ids.home);
    };
    const savePlan = () => {
      const date = `2026-09-${String(selectedDay).padStart(2, '0')}`;
      const start = dayTime(date, selectedWindow);
      if (!Number.isFinite(start)) { setError('Choose a valid time.'); return; }
      local.update(current => ({ plans: [...(current.plans ?? []), { id: String(Date.now()), activity: activityLabels[selectedActivity] ?? 'Lari', start, end: start + duration * 60000, city: area.includes('Bandung') ? 'Bandung' : 'Jakarta' }] }));
      setSavedPlan(true); go(ids.upcoming);
    };
    const saveSession = () => {
      const start = dayTime(logDate, logStart), end = dayTime(logDate, logEnd);
      const invalid = sessionError(start, end, local.profile?.sessions ?? []);
      if (invalid) { setError(invalid); navigation.navigate('pWky7'); return; }
      const sessionId = String(Date.now());
      local.update(current => ({ sessions: [...current.sessions, { id: sessionId, activity: activityLabels[selectedActivity] ?? 'Lari', city: area.includes('Bandung') ? 'Bandung' : 'Jakarta', start, end, exposure: null }] }));
      setSavedSessionId(sessionId); go(ids.logged);
    };
    const saveCheckin = () => {
      const rating = comfort === 'Comfortable' ? 'Nyaman' : comfort === 'Uncomfortable' ? 'Kurang nyaman' : 'Cukup';
      local.update(current => ({ sessions: current.sessions.map(session => session.id === savedSessionId ? { ...session, checkIn: { rating, tags: [], levels: { air: 1, heat: 2, uv: 3, rain: 0 } } } : session) }));
      go(ids.savedCheckin);
    };
    const press = (onPress: () => void, label?: string): NodeBinding => ({ onPress, label });
    const selectStyle = (selected: boolean) => ({ backgroundColor: selected ? '#F5F5F7' : '#2C2C2E', borderColor: selected ? '#F5F5F7' : '#38383A' });
    const bind: BindNode = (node, ancestors) => {
      const n = node.name ?? '';
      const content = node.content ?? '';
      const trail = ancestors.map(parent => parent.name ?? '').join('/');
      const last = ancestors.at(-1)?.name ?? '';
      const combined = `${trail}/${n}`;
      if (node.sourceRef && n.startsWith('AV / Tab Bar')) return { style: { width: 350, maxWidth: '100%', alignSelf: 'center' } };
      if (tabScreens[n]) return press(() => { setFilter('All'); setTopic('All'); setQuery(''); navigation.reset({ index: 0, routes: [{ name: tabScreens[n] }] }); }, n === 'Tab Journal' ? 'Activities' : n.replace('Tab ', ''));
      if (n === 'Back' || n.startsWith('Close ') || n === 'Close' || n === 'Close Icon') return press(back, 'Back');
      if (n === 'Scrim' || n.includes('scrim') || n === 'Modal backdrop') return press(back, 'Dismiss');
      if (n === 'Tab Bar Wrapper') return { style: { justifyContent: 'center', alignItems: 'center' } };

      // Real native inputs keep the typography, padding and field containers from the design.
      if (node.type === 'text' && n === 'Value' && /Field (Full name|Email|Password|Confirm password)/i.test(trail)) {
        const field = [...ancestors].reverse().find(parent => parent.name?.startsWith('Field '))?.name ?? '';
        const isPassword = /password/i.test(field);
        const value = /Full name/.test(field) ? name : /Email/.test(field) ? email : /Confirm/.test(field) ? confirm : password;
        const change = /Full name/.test(field) ? setName : /Email/.test(field) ? setEmail : /Confirm/.test(field) ? setConfirm : setPassword;
        return { input: { value, onChangeText: change, secureTextEntry: isPassword && !visiblePassword, autoCapitalize: /Full name/.test(field) ? 'words' : 'none', autoCorrect: false, keyboardType: /Email/.test(field) ? 'email-address' : 'default', accessibilityLabel: field.replace('Field ', '') } };
      }
      if (node.type === 'icon' && node.icon === 'eye') return press(() => setVisiblePassword(!visiblePassword), visiblePassword ? 'Hide password' : 'Show password');
      if (n === 'Inline Error') return { style: { opacity: error ? 1 : 0 } };
      if (n === 'Error Text' && error) return { content: error };
      if (n === 'Invalid time error' && error) return { content: error };
      if (n === 'Button Create account' || n === 'Button Log in') return press(signIn);
      if (n === 'Login Alt') return press(() => go(ids.register));
      if (n === 'Register Alt' || n === 'Forgot Alt') return press(() => go(ids.login));
      if (n.startsWith('Forgot password')) return press(() => go(ids.reset));
      if (n === 'Button Send reset link') return press(() => nativeNotice('Password recovery', 'Email recovery is not available for this local demo.'));

      if (n === 'Button Continue' || n === 'Button Skip' || n === 'Area sentuh Skip') return press(() => go(onboarding[Math.min(onboarding.indexOf(id) + 1, onboarding.length - 1)]));
      if (n === 'Button Explore my daily outlook') return press(finishSetup);
      if (n.startsWith('Chip ') || (id === ids.sensitivity && node.type === 'frame' && node.children?.some(child => child.name === 'Checkbox'))) {
        const initial = descendants(node).some(child => child.name === 'Selected' || child.icon === 'check');
        const isSelected = checked[n] ?? initial;
        return { onPress: () => toggle(n, initial), selected: isSelected, style: { borderColor: isSelected ? '#F5F5F7' : '#38383A' } };
      }
      if (n === 'Checkbox' && id === ids.sensitivity) {
        const option = ancestors.at(-1)!;
        const initial = descendants(option).some(child => child.icon === 'check');
        const selected = checked[option.name!] ?? initial;
        return { style: { backgroundColor: selected ? '#F5F5F7' : 'transparent' }, children: selected ? <LucideCheck /> : null };
      }
      if ((n === 'Selected' || n === 'Not selected' || n === 'Checkbox') && ancestors.some(parent => parent.name?.startsWith('Chip '))) {
        const chip = [...ancestors].reverse().find(parent => parent.name?.startsWith('Chip '))!;
        const initial = descendants(chip).some(child => child.name === 'Selected');
        const isSelected = checked[chip.name!] ?? initial;
        return { style: { backgroundColor: isSelected ? '#F5F5F7' : 'transparent' }, children: isSelected ? <LucideCheck /> : null };
      }
      if (n === 'GPS Option' || n === 'Confirm area and return') return press(() => {
        if (n === 'Confirm area and return') go(areaReturn);
        else choose('Location', ['Kebayoran Baru, Jakarta Selatan', 'Bandung, Coblong', 'Jakarta Pusat, Gambir'], setArea);
      });
      if (n === 'Back without changing area') return press(back);
      if (/Use (my current|this) location|Use this area/i.test(nodeText(node)) && node.type === 'frame' && node.children?.length === 1) return press(() => {
        if (/Use this area/i.test(nodeText(node))) go(areaReturn);
        else choose('Location', ['Kebayoran Baru, Jakarta Selatan', 'Bandung, Coblong', 'Jakarta Pusat, Gambir'], setArea);
      });
      if (node.type === 'text' && /^(Search Value|Search placeholder|Search Placeholder)$/.test(n)) return { input: { value: query, onChangeText: setQuery, placeholder: content, accessibilityLabel: content } };
      if (node.type === 'frame' && /Recent|Result|Location/.test(n) && /Bandung|Jakarta Pusat|Kebayoran Lama/.test(nodeText(node)) && !n.includes('Body') && node.children && node.children.length < 4) return press(() => { setArea(nodeText(node).includes('Bandung') ? 'Bandung, Coblong' : nodeText(node).includes('Kebayoran Lama') ? 'Kebayoran Lama, Jakarta Selatan' : 'Jakarta Pusat, Gambir'); });
      if (node.type === 'text' && /Location$|Planned area value|Selected district|Area value/.test(n) && /Kebayoran/.test(content)) return { content: area };

      if (n.startsWith('Select ') && /September 2026/.test(n)) {
        const date = Number(n.match(/\d+/)?.[0] ?? 24);
        return { onPress: () => setSelectedDay(date), selected: selectedDay === date };
      }
      if (/^Date \d+( · selected)?$/.test(n)) return { style: { backgroundColor: Number(n.match(/\d+/)?.[0]) === selectedDay ? '#F5F5F7' : 'transparent' } };
      if (/^Day \d+/.test(n)) return { style: { color: Number(n.match(/\d+/)?.[0]) === selectedDay ? '#000000' : '#FFFFFF' } };
      if (n === 'Avatar' && id === ids.home) return press(() => go(ids.profile));
      if (n === 'Location Row') return press(() => go(ids.location));
      const indicatorRoutes: Record<string, string> = { 'Air quality summary': 'pyuCR', 'Heat index summary': 'txTun', 'UV index summary': 'ZEGgm', 'Rain summary': 'QSXzl' };
      if (indicatorRoutes[n]) return press(() => go(indicatorRoutes[n]));
      if (/^Plan activity (·|action)|^Add session$/.test(n)) return press(() => go(n === 'Add session' ? ids.log : n === 'Plan activity action' ? 'eps0R' : ids.plan));
      if (/^Open (Running|newly saved|Cycling) plan/.test(n)) return press(() => go('zFkNe'));
      if (n.startsWith('Edit the selected plan')) return press(() => go(ids.plan));
      if (n.startsWith('Log the selected plan')) return press(() => go('Lesqj'));
      if (/^Open rain|Rain detail|Rain and commute card/.test(n) || /Open rain detail/.test(content)) return press(() => go('A1zm7I'));
      if (n === 'Upcoming tab') return press(() => go(ids.upcoming));
      if (n === 'Logged tab') return press(() => go(ids.logged));
      if (n.includes('Plan type') || n === 'Plan activity action') return press(() => go('eps0R'));
      if (/One-time plan|One time plan/i.test(n)) return press(() => go(ids.plan));
      if (/Weekly routine/i.test(n)) return press(() => go('x8QGQZ'));
      if (n === 'Save routine') return press(() => {
        const days = ['Mon', 'Tue · selected', 'Wed', 'Thu · selected', 'Fri', 'Sat', 'Sun'];
        const selected = days.flatMap((day, i) => (checked[`routine-${day}`] ?? day.includes('selected')) ? [(i + 1) % 7] : []);
        if (!selected.length) { nativeNotice('Repeat weekly', 'Choose at least one day.'); return; }
        const first = dayTime(fixtureDate, routineStart);
        const plans = Array.from({ length: 7 }, (_, offset) => first + offset * 86400000)
          .filter(start => selected.includes(new Date(start).getUTCDay()))
          .map(start => ({ id: `routine-${Date.now()}-${start}`, activity: activityLabels[selectedActivity] ?? 'Lari' as Activity, start, end: start + duration * 60000, city: area.includes('Bandung') ? 'Bandung' as const : 'Jakarta' as const }));
        local.update(current => ({ plans: [...(current.plans ?? []), ...plans] }));
        setSavedPlan(true); go('JpEOA');
      });
      if (n === 'Cancel routine setup') return press(back);
      if (['Mon', 'Tue · selected', 'Wed', 'Thu · selected', 'Fri', 'Sat', 'Sun'].includes(n) && id === 'x8QGQZ') {
        const selected = checked[`routine-${n}`] ?? n.includes('selected');
        return { onPress: () => toggle(`routine-${n}`, n.includes('selected')), selected, style: selectStyle(selected) };
      }
      if (n === 'Choose activity' || n.startsWith('Activity field ·') || n === 'Activity dropdown') return press(() => { setPickerReturn(id); go('CMm5S'); }, `Activity ${selectedActivity}`);
      if (/^Select (Running|Cycling|Walking|Commute)$/.test(n)) return press(() => { setSelectedActivity(n.replace('Select ', '')); go(pickerReturn); });
      if (n === 'Selected activity' || (n === 'Selected value' && /Activity/.test(trail))) return { content: selectedActivity };
      if (n === 'Duration field' || n === 'Choose duration') return press(() => choose('Duration', ['15 min', '30 min', '45 min', '60 min'], value => setDuration(parseInt(value, 10))));
      if (n === 'Selected duration' || (n === 'Selected value' && /Duration/.test(trail))) return { content: `${duration} min` };
      if (n === 'Choose start time') return press(() => choose('Start time', ['06:00', '06:30', '07:00', '07:30', '08:00', '17:00'], setRoutineStart));
      if (n === 'Selected value' && /Start time/.test(trail)) return { content: routineStart };
      if (/Planned area( ·| field)|Change area/.test(n) && node.type === 'frame') return press(() => { setAreaReturn(id); go(id === ids.log || id === 'Lesqj' ? 'AjkkL' : 'eLIx7'); });
      if (n === 'Best Window Card') return press(() => { setSelectedWindow('10:30'); go(ids.plan); });
      if (n === 'Alt Window 1' || n === 'Alternative window 1' || n.startsWith('11:00–11:30')) return press(() => { setSelectedWindow('11:00'); go('T0XY8'); });
      if (n === 'Alt Window 2' || n === 'Alternative window 2' || n === 'Window 16:30–17:00') return press(() => setSelectedWindow('16:30'));
      if (/Save plan ·/.test(n)) return press(savePlan);
      if (/Prepare gear ·/.test(n) || n === 'CW Link') return press(() => go('Lxxjx'));
      if (/^Open score factors$|^Selected window score and factor breakdown|^See score button$/.test(n)) return press(() => go('ua08u'));
      if (n === 'Method Button') return press(() => go('MtzwC'));
      if (/^Check another time/.test(n)) return press(() => go('xXRNA'));
      if (n === 'Hours value') return { input: { value: customHour, onChangeText: setCustomHour, keyboardType: 'number-pad', maxLength: 2, accessibilityLabel: 'Hour', textAlign: 'center' } };
      if (n === 'Minutes value') return { input: { value: customMinute, onChangeText: setCustomMinute, keyboardType: 'number-pad', maxLength: 2, accessibilityLabel: 'Minute', textAlign: 'center' } };
      if (n === 'Calculated session time') return { content: `${customHour.padStart(2, '0')}:${customMinute.padStart(2, '0')} → ${String((Number(customHour) + Math.floor((Number(customMinute) + duration) / 60)) % 24).padStart(2, '0')}:${String((Number(customMinute) + duration) % 60).padStart(2, '0')}` };
      if (/^Use this time/.test(n)) return press(() => { const clock = `${customHour.padStart(2, '0')}:${customMinute.padStart(2, '0')}`; if (!Number.isFinite(dayTime(fixtureDate, clock))) { nativeNotice('Check the time', 'Use a valid 24-hour time.'); return; } setSelectedWindow(clock); go('oV8Th'); });
      if (id === 'oV8Th' && n === 'Start time' && content === '14:15') return { content: selectedWindow };
      if (id === 'oV8Th' && n === 'End time' && content === '14:45') {
        const end = dayTime(fixtureDate, selectedWindow) + duration * 60000;
        return { content: new Date(end + 7 * 3600000).toISOString().slice(11, 16) };
      }
      if (savedPlan && n === 'Running time window' && /Running · saved plan/.test(trail)) {
        const end = dayTime(fixtureDate, selectedWindow) + duration * 60000;
        return { content: `${selectedWindow} → ${new Date(end + 7 * 3600000).toISOString().slice(11, 16)}` };
      }
      if (n === 'Logged · Date filter' || /Choose date|Date selector/.test(n) && node.type === 'frame' && node.height === 44) return press(() => { setCalendarReturn(id); go('g1lxA'); });
      if (/^Day \d+$/.test(n) && /Calendar/.test(trail)) return press(() => { setLogDate(`2026-09-${String(Number(content)).padStart(2, '0')}`); go(calendarReturn); });
      if (/^Sep \d+/.test(n) && id === 'g1lxA') return press(() => { setLogDate(`2026-09-${String(Number(n.match(/\d+/)?.[0])).padStart(2, '0')}`); go(calendarReturn); });
      if (/^Open (Running|Commute) session/.test(n)) return clearedSessions ? { hidden: true } : press(() => go(ids.detail));
      if (/^Open Activity insights$|Row Comfort pattern|Activity insights (link|card)/i.test(n)) return press(() => go(ids.insights));
      if (n === 'View sessions' || n === 'View 12 runs' || /Browse.*sessions|Running sessions|Open.*sessions/i.test(n) && node.type === 'frame') return press(() => go('A5bjv2'));
      if (id === 'A5bjv2' && node.type === 'frame' && /^\w{3}, \d+ Sep ·/.test(n)) return press(() => go('LucZa'));
      if (n === 'Field Date') return press(() => { setCalendarReturn(id); go('g1lxA'); });
      if (node.type === 'text' && n === 'Field Value' && /Field (Started|Ended)/.test(trail)) return { input: { value: /Ended/.test(trail) ? logEnd : logStart, onChangeText: /Ended/.test(trail) ? setLogEnd : setLogStart, accessibilityLabel: /Ended/.test(trail) ? 'Actual end' : 'Actual start', keyboardType: 'numbers-and-punctuation', maxLength: 5 } };
      if (node.type === 'text' && n === 'Field Value' && /Field Date/.test(trail) && logDate !== fixtureDate) return { content: new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(Date.parse(logDate)).replace('Sept', 'Sep') };
      if (n === 'Save' && ['Iclfq', 'Lesqj', 'pWky7'].includes(id)) return press(saveSession);
      if (n.startsWith('Add check-in')) return node.type === 'frame' ? press(() => go(ids.checkin)) : undefined;
      if (/^Feel (Comfortable|Neutral|Uncomfortable)/.test(n)) {
        const rating = n.match(/^Feel (Comfortable|Neutral|Uncomfortable)/)![1];
        return { onPress: () => setComfort(rating), selected: rating === comfort, style: { borderColor: rating === comfort ? '#F5F5F7' : '#38383A', backgroundColor: rating === comfort ? '#2C2C2E' : '#1C1C1E' } };
      }
      if (n === 'Done' && [ids.checkin, 'N7AAx'].includes(id)) return press(saveCheckin);
      if (n === 'Skip check-in') return press(() => go(ids.detail));
      if (n === 'Saved comfort response' || n === 'Saved comfort rating') return node.type === 'text' ? { content: comfort } : undefined;
      if (n === 'Edit check-in') return press(() => go('N7AAx'));
      if (n === 'Delete check-in') return press(() => {
        if (id !== 'G2saI') go('G2saI');
        else { local.update(current => ({ sessions: current.sessions.map(session => session.id === savedSessionId ? { ...session, checkIn: undefined } : session) })); go('m7j7z'); }
      });
      if (n === 'Cancel' || n === 'Cancel Button') return press(back);
      if (n === 'Cancel plan selection') return press(back);
      if (n === 'Clear check-ins') return press(() => {
        local.update(current => ({ sessions: current.sessions.map(session => ({ ...session, checkIn: undefined })) }));
        go('FM3d3');
      });
      if (n === 'Save check-in' || n === 'Save changes' && id === 'N7AAx') return press(saveCheckin);

      if (n.startsWith('Filter ') && node.type === 'frame') {
        const category = n.slice(7);
        return { onPress: () => setFilter(category), selected: category === filter, style: { backgroundColor: category === filter ? '#F5F5F7' : '#2C2C2E' } };
      }
      if (n === 'Filter Label') return { style: { color: last.replace('Filter ', '') === filter ? '#000000' : '#FFFFFF' } };
      if (n.startsWith('Facility ') && node.type === 'frame' && !/detail|Head|Foot/.test(n)) {
        const text = nodeText(node).toLowerCase();
        const match = filter === 'All' || text.includes(filter === 'Hospital' ? 'hospital' : filter === 'Puskesmas' ? 'community health' : filter.toLowerCase());
        return { hidden: !match || Boolean(query && !text.includes(query.toLowerCase())), onPress: () => go('ccIJ9') };
      }
      if (n === 'Directions Button') return press(() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(area)}`));
      if (n.startsWith('Cat ') && node.type === 'frame') {
        const category = n.slice(4); return { onPress: () => setTopic(category), selected: category === topic, style: { backgroundColor: category === topic ? '#F5F5F7' : '#2C2C2E' } };
      }
      if (n === 'Cat Label') return { style: { color: last.replace('Cat ', '') === topic ? '#000000' : '#FFFFFF' } };
      if (id === ids.discover && (n.startsWith('Article ') && node.type === 'frame' && !n.includes('Text') || n === 'Cover')) return { hidden: topic !== 'All' && !nodeText(node).toLowerCase().includes(topic === 'Sun & UV' ? 'uv' : topic.toLowerCase()), onPress: () => go('ElOZr') };
      if (/Source Link|Article Source|Source row/.test(n) && node.type === 'frame') return press(() => void Linking.openURL('https://www.epa.gov/pm-pollution/particulate-matter-pm-basics'));
      if (n === 'Score Link' || /Open activity score/.test(content)) return press(() => go(ids.plan));

      if (n === 'Profile Head' || n === 'Row Edit profile') return press(() => go('vUiT9'));
      if (n === 'Profile Name') return { content: local.profile?.name ?? name };
      if (n === 'Profile Email') return { content: local.email ?? email };
      if (n === 'Row Active location') return press(() => go(ids.location));
      if (['Row Environment priorities', 'Row Activities & usual time'].includes(n)) return press(() => go('lTfUB'));
      if (n === 'Row Activities') return press(() => go(ids.activities));
      if (n === 'Row Commute window' || n === 'Row Usual time outside') return press(() => go(ids.commute));
      if (n === 'Row Gear up preferences') return press(() => go('Lxxjx'));
      if (n === 'Row Notifications') return press(() => go('jc2Dv'));
      if (n === 'Row Home screen widget') return press(() => go('dCbA4'));
      if (n === 'Row Privacy & security' || n === 'Row Clear local data' || n === 'Row App settings') return press(() => go('B6V0UN'));
      if (n === 'Row Data sources') return press(() => nativeNotice('Data sources', 'Forecast and air quality: Open-Meteo. Official weather warnings: BMKG. Map: OpenStreetMap / OpenFreeMap. This UI uses the supplied design examples.'));
      if (n === 'Row About Aeriva') return press(() => nativeNotice('AERIVA', 'Know your environment. Plan your day.\nVersion 1.0.0'));
      if (/Log out|Logout/.test(n) && node.type === 'frame') return press(() => { local.signOut(); navigation.reset({ index: 0, routes: [{ name: ids.login }] }); });
      if (id === 'vUiT9' && /^Save/.test(n) && node.type === 'frame') return press(() => { local.update({ name }); back(); });
      if (n === 'Toggle') {
        const row = [...ancestors].reverse().find(parent => parent.name?.startsWith('Row '));
        const key = row?.name ?? combined;
        const initial = typeof node.fill === 'string' && node.fill.includes('accent');
        const selected = checked[key] ?? initial;
        return { onPress: () => toggle(key, initial), selected, label: key.replace('Row ', ''), style: { backgroundColor: selected ? '#F5F5F7' : '#38383A', justifyContent: selected ? 'flex-end' : 'flex-start' } };
      }
      if (n.startsWith('Row ') && /Session log|Comfort check-ins|Cached forecast/.test(n) && ['B6V0UN', 'FM3d3', 'LcYdB'].includes(id)) return press(() => {
        if (n.includes('Comfort')) go('LcYdB');
        else if (Platform.OS === 'web' ? globalThis.confirm(`Clear ${n.slice(4).toLowerCase()}?`) : false) { if (n.includes('Session')) { local.update({ sessions: [] }); setClearedSessions(true); } }
        else if (Platform.OS !== 'web') Alert.alert(`Clear ${n.slice(4).toLowerCase()}?`, 'This removes the saved data from this device.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => { if (n.includes('Session')) { local.update({ sessions: [] }); setClearedSessions(true); } } }]);
      });
      if (n.startsWith('Open device settings')) return press(() => void Linking.openSettings());
      if (n.startsWith('Item ') && !['Item Text'].includes(n) && node.type === 'frame' && id === 'Lxxjx') {
        const initial = descendants(node).some(child => child.icon === 'check');
        return { onPress: () => toggle(n, initial), selected: checked[n] ?? initial };
      }
      if (n === 'Check' && id === 'Lxxjx' && last.startsWith('Item ')) {
        const item = ancestors.at(-1)!;
        const initial = descendants(item).some(child => child.icon === 'check');
        const selected = checked[last] ?? initial;
        return { style: { backgroundColor: selected ? '#F5F5F7' : 'transparent' }, children: selected ? <LucideCheck /> : null };
      }
      if (clearedSessions && /^Open (Running|Commute) session/.test(n)) return { hidden: true };
      if (!savedPlan && n === 'Plan saved banner') return { hidden: true };
      return undefined;
    };
    let extra: React.ReactNode;
    const extension = id === ids.home ? screens.jJqHn : id === ids.profile ? screens.P4OJQ1 : id === 'ElOZr' ? screens.oybqf : id === 'B6V0UN' ? screens.FM3d3 : undefined;
    if (extension) {
      const body = extension.children?.find(child => child.name === 'Body');
      if (body) extra = <View style={{ width: '100%', gap: body.gap ?? 16, marginTop: id === ids.home ? 32 : 0 }}>{body.children?.filter(child => child.name !== 'Spacer' && !['Article Header', 'Article Image'].includes(child.name ?? '')).map(child => <NativeNode key={child.id} node={child} ancestors={[extension, body]} />)}</View>;
    }
    return <View style={{ flex: 1, paddingTop: Platform.OS === 'web' ? 0 : Math.max(58, insets.top), backgroundColor: '#000000', ...(Platform.OS === 'web' ? { borderColor: '#38383A', borderWidth: 1, borderRadius: 24, overflow: 'hidden' } : {}) }}>
      <PenScreen screenId={id} bind={bind} bottomInset={insets.bottom} extra={extra} />
      {error && id !== ids.login && id !== 'pWky7' ? <View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, bottom: 104, padding: 12, borderRadius: 12, backgroundColor: '#2C2C2E' }}><Text style={[textStyle, { color: '#FF6482' }]}>{error}</Text></View> : null}
    </View>;
  }
  const preview = Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('screen') : null;
  if (fontError) return <SafeAreaProvider><View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', padding: 24 }}><Text style={{ color: '#FFF' }}>Font could not be loaded. Restart the app.</Text></View></SafeAreaProvider>;
  if (!loaded || !local.ready || !viewReady) return <SafeAreaProvider><StatusBar style="light" /><View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#F5F5F7" /></View></SafeAreaProvider>;
  const initial = preview && screens[preview] ? preview : local.email && local.profile?.preferences ? ids.home : ids.login;
  return <SafeAreaProvider><StatusBar style="light" />
    <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 390 : undefined, alignSelf: 'center', backgroundColor: '#000000' }}>
      <NavigationContainer theme={DarkTheme}>
        <Stack.Navigator initialRouteName={initial} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' }, animation: 'fade', animationDuration: 200 }}>
          {Object.keys(screens).map(id => <Stack.Screen key={id} name={id} options={{ title: screens[id].name }}>
            {({ navigation }) => <DesignRoute id={id} navigation={navigation} render={renderScreen} />}
          </Stack.Screen>)}
        </Stack.Navigator>
      </NavigationContainer>
    </View>
  </SafeAreaProvider>;
}

function LucideCheck() {
  return <Text style={{ color: '#000000', fontSize: 12, lineHeight: 14, fontFamily: 'SFProText700' }}>✓</Text>;
}
