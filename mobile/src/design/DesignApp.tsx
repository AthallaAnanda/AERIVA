import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, AppState, Linking, Platform, Pressable, Text, View } from 'react-native';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { validateSignIn } from '../ApiService';
import { authenticate, getPlanningData, getRecommendation } from '../coreApi';
import type { PlanningData, Recommendation } from '../coreApi';
import { defaults, dayTime, localClock, localDay, sessionError } from '../domain';
import type { Activity } from '../ApiService';
import { useLocalProfile } from '../local';
import { NativeNode, PenScreen, descendants, nodeText, screens } from './PenNative';
import { forecastBinding } from './forecastBindings';
import { dayOffset, displayDate, monthCells } from '../calendar';
import MapPicker from './MapPicker';
import type { MapPoint } from './MapPicker';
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
const defaultPoint: MapPoint = { latitude: -6.2449, longitude: 106.7985 };
const recentAreas: Record<string, { label: string; point: MapPoint }> = {
  'Recent Jakarta Pusat': { label: 'Gambir, Jakarta Pusat', point: { latitude: -6.1767, longitude: 106.8306 } },
  'Recent Bandung': { label: 'Coblong, Bandung', point: { latitude: -6.8915, longitude: 107.6107 } },
  'Recent Surabaya': { label: 'Gubeng, Surabaya', point: { latitude: -7.2794, longitude: 112.7521 } },
};
const englishActivity: Record<string, string> = { Lari: 'Running', Bersepeda: 'Cycling', 'Jalan kaki': 'Walking', 'Perjalanan harian': 'Commute' };

function copyRow(node: PenNode, suffix: string, values: Record<string, string>): PenNode {
  return { ...node, id: `${node.id}-${suffix}`, name: values[node.name ?? ''] !== undefined && node.type !== 'text' ? values[node.name ?? ''] : node.name,
    ...(node.type === 'text' && values[node.name ?? ''] !== undefined ? { content: values[node.name ?? ''] } : {}),
    children: node.children?.map(child => copyRow(child, suffix, values)) };
}

function nativeNotice(title: string, message: string) {
  if (Platform.OS === 'web') globalThis.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

export default function DesignApp() {
  const [loaded, fontError] = useFonts(fonts);
  const local = useLocalProfile();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [authPending, setAuthPending] = useState(false);
  const sessionToken = useRef<string | null>(null);
  const [forecastSession, setForecastSession] = useState<string | null>(null);
  const [liveForecast, setLiveForecast] = useState<PlanningData | null>(null);
  const [recommendation, setRecommendation] = useState<Recommendation | null>(null);
  const [recommendationError, setRecommendationError] = useState('');
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [forecastError, setForecastError] = useState('');
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastRetry, setForecastRetry] = useState(0);
  const [forecastDay, setForecastDay] = useState(0);
  const [today, setToday] = useState(() => localDay());
  const [visiblePassword, setVisiblePassword] = useState(false);
  const [error, setError] = useState('');
  const [area, setArea] = useState('Kebayoran Baru, Jakarta Selatan');
  const [point, setPoint] = useState<MapPoint | null>(defaultPoint);
  const [planPlace, setPlanPlace] = useState<{ label: string; point: MapPoint | null } | null>(null);
  const [sessionPlace, setSessionPlace] = useState<{ label: string; point: MapPoint } | null>(null);
  const [mapPoint, setMapPoint] = useState<MapPoint>(defaultPoint);
  const [mapArea, setMapArea] = useState('Kebayoran Baru, Jakarta Selatan');
  const [mapSelected, setMapSelected] = useState(true);
  const [mapVersion, setMapVersion] = useState(0);
  const [locationBusy, setLocationBusy] = useState(false);
  const locationLookup = useRef(0);
  const [locationReturn, setLocationReturn] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [topic, setTopic] = useState('All');
  const [article, setArticle] = useState<{ title: string; meta: string; category: string }>();
  const [facility, setFacility] = useState<{ name: string; type: string; distance: string; address: string; hours: string }>();
  const [selectedDay, setSelectedDay] = useState(0);
  const [selectedActivity, setSelectedActivity] = useState('Running');
  const [duration, setDuration] = useState(30);
  const [routineStart, setRoutineStart] = useState('07:00');
  const [selectedWindow, setSelectedWindow] = useState(() => localClock((Math.floor(Date.now() / 1800000) + 1) * 1800000));
  const [customHour, setCustomHour] = useState('14');
  const [customMinute, setCustomMinute] = useState('15');
  const [logStart, setLogStart] = useState(() => { const midnight = new Date(); midnight.setHours(0, 0, 0, 0); return localClock(Math.max(midnight.getTime(), Date.now() - 1800000)); });
  const [logEnd, setLogEnd] = useState(() => localClock(Date.now()));
  const [logDate, setLogDate] = useState(() => localDay());
  const [calendarMonth, setCalendarMonth] = useState(() => { const now = new Date(); return { year: now.getFullYear(), month: now.getMonth() }; });
  const [comfort, setComfort] = useState('Neutral');
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [clearedSessions, setClearedSessions] = useState(false);
  const [savedSessionId, setSavedSessionId] = useState<string>();
  const [savedPlan, setSavedPlan] = useState(false);
  const [calendarReturn, setCalendarReturn] = useState(ids.logged);
  const [areaReturn, setAreaReturn] = useState(ids.log);
  const [pickerReturn, setPickerReturn] = useState(ids.plan);
  const [viewReady, setViewReady] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    void AsyncStorage.getItem('aeriva:design-preferences:v1').then(saved => {
      if (saved) {
        const value = JSON.parse(saved);
        if (typeof value.area === 'string') { setArea(value.area); if (value.location && Number.isFinite(value.location.latitude) && Number.isFinite(value.location.longitude)) setPoint(value.location); else if (value.area !== 'Kebayoran Baru, Jakarta Selatan') setPoint(null); }
        if (value.checked && typeof value.checked === 'object') setChecked(value.checked);
      }
    }).catch(() => undefined).finally(() => setViewReady(true));
  }, []);
  useEffect(() => {
    if (viewReady) void AsyncStorage.setItem('aeriva:design-preferences:v1', JSON.stringify({ area, checked, location: point })).catch(() => undefined);
  }, [area, checked, point, viewReady]);

  useEffect(() => {
    let hour = Math.floor(Date.now() / 3600000);
    let previousDay = localDay();
    const refresh = () => {
      const currentDay = localDay();
      if (previousDay !== currentDay) { const oldDay = previousDay; previousDay = currentDay; setToday(currentDay); setLogDate(value => value === oldDay ? currentDay : value); setForecastDay(0); setSelectedDay(0); }
      const currentHour = Math.floor(Date.now() / 3600000);
      if (currentHour !== hour) { hour = currentHour; setForecastRetry(value => value + 1); }
    };
    const timer = setInterval(refresh, 30000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, []);

  useEffect(() => {
    if (!forecastSession) { setLiveForecast(null); setRecommendation(null); return; }
    if (!point) { setLiveForecast(null); setRecommendation(null); setRecommendationLoading(false); setForecastLoading(false); setForecastError('Lokasi ini belum memiliki koordinat. Pilih area yang tersedia.'); return; }
    let active = true;
    const start = new Date(Math.floor(Date.now() / 3600000) * 3600000);
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 5));
    setForecastLoading(true); setForecastError(''); setLiveForecast(null);
    setRecommendationLoading(true); setRecommendationError(''); setRecommendation(null);
    void getPlanningData(forecastSession, point.latitude, point.longitude, start, end).then(data => {
      if (active) setLiveForecast(data);
    }).catch(cause => {
      if (active) setForecastError(cause instanceof Error ? cause.message : 'Prakiraan belum tersedia.');
    }).finally(() => { if (active) setForecastLoading(false); });
    void getRecommendation(forecastSession, point.latitude, point.longitude, start, new Date(start.getTime() + 24 * 3600000)).then(data => {
      if (active) setRecommendation(data);
    }).catch(cause => {
      if (active) setRecommendationError(cause instanceof Error ? cause.message : 'Rekomendasi belum tersedia.');
    }).finally(() => { if (active) setRecommendationLoading(false); });
    return () => { active = false; };
  }, [forecastSession, point, forecastRetry]);

  const toggle = (key: string, initial = false) => {
    const next = { ...checked, [key]: !(checked[key] ?? initial) };
    setChecked(next);
    local.update({ uiSettings: { area, checked: next, ...(point ? { location: point } : {}) } });
  };
  const changeArea = (next: string, location: MapPoint) => { setArea(next); setPoint(location); local.update(current => ({ uiSettings: { area: next, checked, location }, ...(current.preferences ? { preferences: { ...current.preferences, city: next } } : {}) })); };
  function renderScreen(id: string, navigation: Navigation, insets: Insets) {
    const selectedDate = dayOffset(selectedDay, dayTime(today, '12:00'));
    const plansForDay = (local.profile?.plans ?? []).filter(plan => localDay(plan.start) === selectedDate).sort((a, b) => a.start - b.start);
    const sessionsForDay = (local.profile?.sessions ?? []).filter(session => localDay(session.start) === logDate).sort((a, b) => a.start - b.start);
    const runningSessions = (local.profile?.sessions ?? []).filter(session => session.activity === 'Lari' && session.start >= Date.now() - 30 * 86400000 && session.start <= Date.now()).sort((a, b) => b.start - a.start);
    const go = (target: string) => { setError(''); navigation.navigate(target); };
    const back = () => { setError(''); navigation.canGoBack() ? navigation.goBack() : go(local.email ? ids.home : ids.login); };
    const coordinateLabel = (p: MapPoint) => `${p.latitude.toFixed(4)}, ${p.longitude.toFixed(4)}`;
    const resolveLabel = async (p: MapPoint) => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (permission.status !== 'granted' || Platform.OS === 'web') return coordinateLabel(p);
        const [address] = await Promise.race([Location.reverseGeocodeAsync(p), new Promise<Location.LocationGeocodedAddress[]>(resolve => setTimeout(() => resolve([]), 5000))]);
        return [address?.district ?? address?.subregion, address?.city ?? address?.region].filter(Boolean).filter((value, index, all) => all.indexOf(value) === index).join(', ') || coordinateLabel(p);
      } catch { return coordinateLabel(p); }
    };
    const useCurrentLocation = async () => {
      if (locationBusy) return;
      setLocationBusy(true);
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== 'granted') throw new Error('Izin lokasi belum diberikan. Cari lokasi atau pilih titik di peta.');
        const result = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Lokasi belum ditemukan. Periksa GPS atau pilih titik di peta.')), 15000))]);
        const next = { latitude: result.coords.latitude, longitude: result.coords.longitude };
        changeArea(await resolveLabel(next), next);
      } catch (cause) { nativeNotice('Lokasi belum tersedia', cause instanceof Error ? cause.message : 'Periksa GPS atau pilih titik di peta.'); }
      finally { setLocationBusy(false); }
    };
    const searchLocation = async (forMap: boolean) => {
      const search = query.trim();
      if (!search || locationBusy) return;
      locationLookup.current++;
      if (Platform.OS === 'web') { nativeNotice('Cari lokasi', 'Pencarian alamat menggunakan layanan lokasi perangkat. Di browser, pilih titik pada peta.'); return; }
      setLocationBusy(true);
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== 'granted') throw new Error('Pencarian alamat memerlukan izin lokasi. Kamu juga bisa memilih titik di peta.');
        const [result] = await Promise.race([Location.geocodeAsync(search), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Pencarian terlalu lama. Coba lagi atau pilih titik di peta.')), 10000))]);
        if (!result) throw new Error('Lokasi tidak ditemukan. Coba nama daerah lain.');
        const next = { latitude: result.latitude, longitude: result.longitude };
        const label = await resolveLabel(next);
        if (forMap) { setMapPoint(next); setMapArea(label); setMapSelected(true); setMapVersion(value => value + 1); }
        else changeArea(label, next);
      } catch (cause) { nativeNotice('Pencarian lokasi', cause instanceof Error ? cause.message : 'Lokasi belum bisa dicari.'); }
      finally { setLocationBusy(false); }
    };
    const pickMap = (next: MapPoint) => {
      const request = ++locationLookup.current;
      setMapPoint(next); setMapArea(coordinateLabel(next)); setMapSelected(true);
      void resolveLabel(next).then(label => { if (request === locationLookup.current) setMapArea(label); });
    };
    const openMap = (returnTo: string, target: string) => {
      const isHome = returnTo === ids.location;
      const selected = isHome ? null : ['Iclfq', 'Lesqj', 'pWky7'].includes(returnTo) ? sessionPlace : planPlace;
      const initialPoint = selected ? selected.point : point;
      locationLookup.current++; setAreaReturn(returnTo); setMapPoint(initialPoint ?? defaultPoint); setMapArea(selected?.label ?? (initialPoint ? area : 'Pilih lokasi di peta')); setMapSelected(Boolean(initialPoint)); setQuery(''); setMapVersion(value => value + 1); go(target);
    };
    const choose = (title: string, options: string[], pick: (value: string) => void) => {
      if (Platform.OS === 'web') {
        const result = globalThis.prompt(`${title}: ${options.join(' / ')}`, options[0]);
        if (result && options.includes(result)) pick(result);
      } else Alert.alert(title, undefined, [...options.map(value => ({ text: value, onPress: () => pick(value) })), { text: 'Cancel', style: 'cancel' }]);
    };
    const finishSetup = () => {
      local.update({ preferences: { ...defaults, city: area, activity: activityLabels[selectedActivity] ?? 'Lari', sensitivity: ['air', 'heat'] } });
      navigation.reset({ index: 0, routes: [{ name: ids.home }] });
    };
    const signIn = async () => {
      if (authPending) return;
      const invalid = validateSignIn(email, password);
      if (invalid || (id === ids.register && (!name.trim() || confirm !== password))) {
        setError(invalid?.message ?? 'Enter your name and confirm your password.');
        return;
      }
      if (id === ids.register && password.length < 12) { setError('Kata sandi minimal 12 karakter.'); return; }
      setAuthPending(true); setError('');
      try {
        const session = await authenticate(email.trim().toLowerCase(), password, id === ids.register ? name.trim() : undefined);
        const profile = await local.signIn(email.trim().toLowerCase(), session.access_token, name.trim() || undefined);
        if (profile.uiSettings) { setArea(profile.uiSettings.area); setChecked(profile.uiSettings.checked); setPoint(profile.uiSettings.location ?? (profile.uiSettings.area === 'Kebayoran Baru, Jakarta Selatan' ? defaultPoint : null)); }
        else local.update({ uiSettings: { area, checked, ...(point ? { location: point } : {}) } });
        sessionToken.current = session.access_token;
        setForecastSession(session.access_token);
        setPassword(''); setConfirm('');
        go(id === ids.register || !profile.preferences ? ids.intro : ids.home);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Tidak dapat masuk. Coba lagi.');
      } finally { setAuthPending(false); }
    };
    const savePlan = () => {
      const start = dayTime(selectedDate, selectedWindow);
      if (!Number.isFinite(start)) { setError('Choose a valid time.'); return; }
      if (start <= Date.now()) { setError('Pilih waktu rencana yang masih akan datang.'); return; }
      const place = planPlace ?? (point ? { label: area, point } : null);
      local.update(current => ({ plans: [...(current.plans ?? []), { id: String(Date.now()), activity: activityLabels[selectedActivity] ?? 'Lari', start, end: start + duration * 60000, city: place?.label ?? area, ...(place?.point ? { location: place.point } : {}) }] }));
      setSavedPlan(true); go(ids.upcoming);
    };
    const saveSession = () => {
      const start = dayTime(logDate, logStart), end = dayTime(logDate, logEnd);
      const invalid = sessionError(start, end, local.profile?.sessions ?? []);
      if (invalid) { setError(invalid); navigation.navigate('pWky7'); return; }
      const sessionId = String(Date.now());
      const place = sessionPlace ?? (point ? { label: area, point } : null);
      local.update(current => ({ sessions: [...current.sessions, { id: sessionId, activity: activityLabels[selectedActivity] ?? 'Lari', city: place?.label ?? area, ...(place ? { location: place.point } : {}), start, end, exposure: null }] }));
      setSavedSessionId(sessionId); go(ids.logged);
    };
    const saveCheckin = () => {
      const rating = comfort === 'Comfortable' ? 'Nyaman' : comfort === 'Uncomfortable' ? 'Kurang nyaman' : 'Cukup';
      local.update(current => ({ sessions: current.sessions.map(session => session.id === savedSessionId ? { ...session, checkIn: { rating, tags: [], levels: null } } : session) }));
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
      const dynamicPlan = n.startsWith('Saved plan:') ? plansForDay.find(plan => plan.id === n.slice(11)) : undefined;
      if (dynamicPlan) return press(() => { setSelectedActivity(englishActivity[dynamicPlan.activity] ?? 'Running'); setSelectedWindow(localClock(dynamicPlan.start)); setDuration(Math.round((dynamicPlan.end - dynamicPlan.start) / 60000)); setPlanPlace({ label: dynamicPlan.city, point: dynamicPlan.location ?? null }); go(ids.plan); });
      const dynamicSession = n.startsWith('Saved session:') ? sessionsForDay.find(session => session.id === n.slice(14)) : undefined;
      if (dynamicSession) return press(() => { setSavedSessionId(dynamicSession.id); go('ZJv5Q'); });
      const insightSession = n.startsWith('Insight session:') ? runningSessions.find(session => session.id === n.slice(16)) : undefined;
      if (insightSession) return press(() => { setSavedSessionId(insightSession.id); go('ZJv5Q'); });
      if (node.sourceRef && n.startsWith('AV / Tab Bar')) return { style: { width: 350, maxWidth: '100%', alignSelf: 'center' } };
      if (tabScreens[n]) return press(() => { setFilter('All'); setTopic('All'); setQuery(''); navigation.reset({ index: 0, routes: [{ name: tabScreens[n] }] }); }, n === 'Tab Journal' ? 'Activities' : n.replace('Tab ', ''));
      if (n === 'Back' || n.startsWith('Close ') || n === 'Close' || n === 'Close Icon') return press(back, 'Back');
      if (n === 'Scrim' || n.includes('scrim') || n === 'Modal backdrop') return press(back, 'Dismiss');
      if (n === 'Tab Bar Wrapper') return { style: { justifyContent: 'center', alignItems: 'center' } };
      const forecast = forecastBinding(node, ancestors, { id, data: liveForecast, recommendation, recommendationLoading, recommendationError, day: forecastDay, area, loading: forecastLoading, error: forecastError, retry: () => setForecastRetry(value => value + 1), select: day => { setForecastDay(day); setSelectedDay(day); } });
      if (forecast) return forecast;
      if (id === 'g1lxA' && n === 'Logged · Monthly calendar' && node.children) {
        const header = node.children.slice(0, 2);
        const row = node.children.find(child => child.name === 'Week 2');
        const ordinary = row?.children?.[0];
        const empty = node.children.find(child => child.name === 'Week 1')?.children?.[0];
        if (row && ordinary && empty) {
          const rows = monthCells(calendarMonth.year, calendarMonth.month).map((week, weekIndex) => ({
            ...row, id: `${row.id}-${weekIndex}`, name: `Calendar week ${weekIndex}`,
            children: week.map((day, index) => {
              if (!day) return { ...empty, id: `calendar-empty-${weekIndex}-${index}` };
              const selected = day === logDate;
              return { ...ordinary, id: `calendar-${day}`, name: `Calendar day ${day}`, children: ordinary.children?.map(wrapper => ({
                ...wrapper, id: `${wrapper.id}-${day}`, fill: selected ? '$av-accent' : undefined,
                children: wrapper.children?.map(textNode => ({ ...textNode, id: `${textNode.id}-${day}`, content: String(Number(day.slice(-2))), fill: selected ? '$av-bg' : '$av-text', fontWeight: selected ? '700' : '500' })),
              })) };
            }),
          }));
          return { children: <>{[...header, ...rows].map(child => <NativeNode key={child.id} node={child} ancestors={[...ancestors, node]} />)}</> };
        }
      }
      if (id === 'g1lxA' && /^Calendar day \d{4}-\d{2}-\d{2}$/.test(n)) return press(() => { setLogDate(n.slice(13)); go(calendarReturn); }, n.slice(13));
      if (id === 'g1lxA' && (n === 'Previous month' || n === 'Next month') && node.type === 'frame') return press(() => setCalendarMonth(current => {
        const date = new Date(current.year, current.month + (n === 'Next month' ? 1 : -1), 1);
        return { year: date.getFullYear(), month: date.getMonth() };
      }));
      if (id === 'g1lxA' && n === 'Current month') return { content: new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) };
      if (node.type === 'text' && n === 'Journal Date') return { content: displayDate(selectedDate, { month: 'long', year: 'numeric' }) };
      if (node.type === 'text' && n === 'Sessions Title') return { content: displayDate(logDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) };
      if (node.type === 'text' && n === 'Date range' && /\d/.test(content)) return { content: `${displayDate(dayOffset(-29), { day: 'numeric', month: 'short' })}–${displayDate(today, { day: 'numeric', month: 'short', year: 'numeric' })}` };
      if (node.type === 'text' && n === 'Session context') return { content: `${selectedActivity} · ${displayDate(selectedDate, { weekday: 'short', day: 'numeric', month: 'short' })} · ${duration} min` };
      if (node.type === 'text' && n === 'Selected plan date and time') return { content: `${displayDate(selectedDate, { weekday: 'short', day: 'numeric', month: 'short' })} · ${selectedWindow} → ${localClock(dayTime(selectedDate, selectedWindow) + duration * 60000)}` };
      if (node.type === 'text' && (n === 'Summary Value' || n === 'Saved area value' || n === 'Row Sub') && /Kebayoran/.test(content)) return { content: area };
      if (node.type === 'text' && n === 'Fac Sub') return { content: 'Example facilities · data not yet connected' };
      if (id === 'A5bjv2' && n === 'Card title' && /Scope/.test(trail)) return { content: `${runningSessions.length} sessions` };
      if (id === 'A5bjv2' && n === 'Show 7 more sessions') return { hidden: true };
      if (id === 'A5bjv2' && n === 'Running session list' && node.children?.[0]) {
        const template = node.children[0];
        return { children: <>{runningSessions.map(session => <NativeNode key={session.id} node={copyRow(template, session.id, {
          [template.name ?? '']: `Insight session:${session.id}`,
          'Session time': `${displayDate(localDay(session.start), { weekday: 'short', day: 'numeric', month: 'short' })} · ${localClock(session.start)}`,
          'Session conditions': 'Conditions unavailable',
          'Comfort check-in': session.checkIn?.rating ?? 'No check-in',
        })} ancestors={[...ancestors, node]} />)}{!runningSessions.length && <Text style={textStyle}>No running sessions in the last 30 days.</Text>}</> };
      }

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
      if (id === ids.register && n === 'Register Hint') return { content: 'Use at least 12 characters.' };
      if (n === 'Invalid time error' && error) return { content: error };
      if (n === 'Button Create account' || n === 'Button Log in') return press(() => { void signIn(); });
      if (n === 'Login Alt') return press(() => go(ids.register));
      if (n === 'Register Alt' || n === 'Forgot Alt') return press(() => go(ids.login));
      if (n.startsWith('Forgot password')) return press(() => go(ids.reset));
      if (n === 'Button Send reset link') return press(() => nativeNotice('Password recovery', 'Email recovery is not available for this local demo.'));

      if (id === ids.location && ['Button Continue', 'Button Skip', 'Area sentuh Skip'].includes(n) && locationReturn) return press(() => { const destination = locationReturn; setLocationReturn(null); go(destination); });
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
      if (n === 'GPS Option') return press(() => { void useCurrentLocation(); }, `Use my current location. Selected: ${area}`);
      if (n === 'GPS Sub') return { content: locationBusy ? 'Mencari lokasi…' : area };
      if (n === 'Confirm area and return') return press(() => {
        if (!mapSelected) { nativeNotice('Pilih lokasi', 'Ketuk peta atau cari lokasi sebelum melanjutkan.'); return; }
        if (areaReturn === ids.location) changeArea(mapArea, mapPoint);
        else if (['Iclfq', 'Lesqj', 'pWky7'].includes(areaReturn)) setSessionPlace({ label: mapArea, point: mapPoint });
        else setPlanPlace({ label: mapArea, point: mapPoint });
        go(areaReturn);
      });
      if (n === 'Back without changing area') return press(back);
      if (id === ids.location && n === 'Or Label') return { content: 'Find a location manually · Open map', label: 'Open map to choose location', onPress: () => openMap(id, 'eLIx7') };
      if (recentAreas[n]) return press(() => changeArea(recentAreas[n].label, recentAreas[n].point));
      if (['eLIx7', 'AjkkL'].includes(id) && n === 'OpenFreeMap · South Jakarta') return { children: <MapPicker key={mapVersion} point={mapPoint} onPick={pickMap} /> };
      if (['eLIx7', 'AjkkL'].includes(id) && n === 'Header contrast gradient') return { pointerEvents: 'none' };
      if (['eLIx7', 'AjkkL'].includes(id) && n === 'Status bar' && Platform.OS !== 'web') return { hidden: true };
      if (['eLIx7', 'AjkkL'].includes(id) && (n === 'Approximate selected district' || n === 'Selected area center')) return { hidden: true };
      if (['eLIx7', 'AjkkL'].includes(id) && n === 'Center on selected area') return press(() => setMapVersion(value => value + 1));
      if (['eLIx7', 'AjkkL'].includes(id) && n === 'District' && node.type === 'text') return { content: mapArea.split(',')[0] || 'Pilih lokasi' };
      if (['eLIx7', 'AjkkL'].includes(id) && n === 'City' && node.type === 'text') return { content: mapArea.split(',').slice(1).join(',').trim() };
      if (id === 'eLIx7' && areaReturn === ids.location && n === 'Title') return { content: 'Choose location' };
      if (id === 'eLIx7' && areaReturn === ids.location && n === 'Area label') return { content: 'LOCATION' };
      if (id === 'eLIx7' && areaReturn === ids.location && n === 'Privacy note') return { content: 'Koordinat dipakai untuk prakiraan dan disimpan pada akun.' };
      if (id === 'AjkkL' && n === 'Privacy note') return { content: 'Area dan koordinat pilihan disimpan untuk prakiraan.' };
      if (node.type === 'text' && n === 'Area Note' && /No coordinates/.test(content)) return { content: 'Area dan koordinat sesi disimpan, tanpa rute perjalanan.' };
      if (node.type === 'text' && n === 'Planned area value') return { content: planPlace?.label ?? area };
      if (node.type === 'text' && n === 'Area Value') return { content: sessionPlace?.label ?? area };
      if (node.type === 'text' && /^(Search Value|Search placeholder|Search Placeholder)$/.test(n)) return { input: { value: query, onChangeText: setQuery, placeholder: content, accessibilityLabel: content, returnKeyType: 'search', onSubmitEditing: () => { if ([ids.location, 'eLIx7', 'AjkkL'].includes(id)) void searchLocation(id !== ids.location); } } };
      if (node.type === 'text' && /Location$|Planned area value|Selected district|Area value/.test(n) && /Kebayoran/.test(content)) return { content: area };

      if (n.startsWith('Select ') && /September 2026/.test(n)) {
        const date = Number(n.match(/\d+/)?.[0] ?? 24) - 24;
        return { onPress: () => { setSelectedDay(date); setForecastDay(date); }, selected: selectedDay === date };
      }
      if (/^Date \d+( · selected)?$/.test(n)) return { style: { backgroundColor: Number(n.match(/\d+/)?.[0]) - 24 === selectedDay ? '#F5F5F7' : 'transparent' } };
      if (/^Day \d+/.test(n)) return { style: { color: Number(n.match(/\d+/)?.[0]) - 24 === selectedDay ? '#000000' : '#FFFFFF' } };
      if (id === ids.home && n === 'Next planned activity') {
        const plan = plansForDay[0];
        if (!plan) return { children: <Text accessibilityLiveRegion="polite" style={textStyle}>No planned activities for this date.</Text> };
        const template = node.children?.[0];
        return { children: template && <NativeNode node={copyRow(template, plan.id, { [template.name ?? '']: `Saved plan:${plan.id}`, 'Planned Running': englishActivity[plan.activity] ?? plan.activity, 'Running time window': `${localClock(plan.start)} → ${localClock(plan.end)}` })} ancestors={[...ancestors, node]} /> };
      }
      if (n.startsWith('Saved plans for Thu 24 Sep')) {
        const template = node.children?.find(child => child.name?.startsWith('Open Running plan'));
        const examples: PenNode[] = [];
        return { children: <>{examples.map(child => <NativeNode key={child.id} node={child} ancestors={[...ancestors, node]} />)}{plansForDay.map(plan => template && <NativeNode key={plan.id} node={copyRow(template, plan.id, { [template.name ?? '']: `Saved plan:${plan.id}`, 'Planned Running': englishActivity[plan.activity] ?? plan.activity, 'Running time window': `${localClock(plan.start)} → ${localClock(plan.end)}`, 'Start time': localClock(plan.start), 'End time': localClock(plan.end) })} ancestors={[...ancestors, node]} />)}{!examples.length && !plansForDay.length ? <Text accessibilityLiveRegion="polite" style={textStyle}>No planned activities for this date.</Text> : null}</> };
      }
      if ([ids.logged, 'g1lxA'].includes(id) && n === 'Sessions') {
        const dateFilter = node.children?.find(child => child.name === 'Logged · Date filter');
        const template = node.children?.find(child => child.name?.startsWith('Open Running session'));
        const examples: PenNode[] = [];
        return { children: <>{dateFilter && <NativeNode node={dateFilter} ancestors={[...ancestors, node]} />}{examples.map(child => <NativeNode key={child.id} node={child} ancestors={[...ancestors, node]} />)}{sessionsForDay.map(session => template && <NativeNode key={session.id} node={copyRow(template, session.id, { [template.name ?? '']: `Saved session:${session.id}`, 'Session Act': englishActivity[session.activity] ?? session.activity, 'Session Time': `${localClock(session.start)}–${localClock(session.end)} · ${session.city}`, 'Session Dur': `${Math.round((session.end - session.start) / 60000)} min` })} ancestors={[...ancestors, node]} />)}{!examples.length && !sessionsForDay.length ? <Text accessibilityLiveRegion="polite" style={textStyle}>No sessions for this date.</Text> : null}</> };
      }
      const shownSession = ['YbLpR', 'ZJv5Q', 'oUgkc', 'w5A3t', 'u4Bn5U', 'rDWlB', 'LucZa', 'N7AAx', 'Lkzmx', 'G2saI', 'm7j7z'].includes(id) ? local.profile?.sessions.find(session => session.id === savedSessionId) : undefined;
      if (shownSession && node.type === 'text') {
        if (n === 'Activity') return { content: englishActivity[shownSession.activity] ?? shownSession.activity };
        if (n === 'Session duration') return { content: `${Math.round((shownSession.end - shownSession.start) / 60000)} min` };
        if (n === 'Actual session time') return { content: `${displayDate(localDay(shownSession.start), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${localClock(shownSession.start)}–${localClock(shownSession.end)}` };
        if (n === 'Session area') return { content: shownSession.city };
        if (/^(Air quality value|Heat index value|UV index value|Status label)$/.test(n) && /Conditions during this session/.test(trail)) return { content: '—' };
      }
      if (!shownSession && node.type === 'text' && n === 'Actual session time' && /2026/.test(content)) return { content: '—' };
      if (!shownSession && node.type === 'text' && n === 'Session area' && /Kebayoran/.test(content)) return { content: '—' };
      if (node.type === 'text' && n === 'Date Line' && /Sep/.test(content)) return { content: `${area}, ${displayDate(today, { weekday: 'long', day: 'numeric', month: 'short' })}` };
      if (n === 'Avatar' && id === ids.home) return press(() => go(ids.profile));
      if (n === 'Location Row') return press(() => { setLocationReturn(id); setQuery(''); go(ids.location); }, `Location: ${area}`);
      const indicatorRoutes: Record<string, string> = { 'Air quality summary': 'pyuCR', 'Heat index summary': 'txTun', 'UV index summary': 'ZEGgm', 'Rain summary': 'QSXzl' };
      if (indicatorRoutes[n]) return press(() => go(indicatorRoutes[n]));
      if (/^Plan activity (·|action)|^Add session$/.test(n)) return press(() => { if (n === 'Add session') setSessionPlace(null); else setPlanPlace(null); go(n === 'Add session' ? ids.log : n === 'Plan activity action' ? 'eps0R' : ids.plan); });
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
        const first = dayTime(today, routineStart);
        const plans = Array.from({ length: 7 }, (_, offset) => first + offset * 86400000)
          .filter(start => selected.includes(new Date(start).getDay()))
          .map(start => ({ id: `routine-${Date.now()}-${start}`, activity: activityLabels[selectedActivity] ?? 'Lari' as Activity, start, end: start + duration * 60000, city: planPlace?.label ?? area, ...((planPlace ? planPlace.point : point) ? { location: (planPlace ? planPlace.point : point)! } : {}) }));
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
      if (/Planned area( ·| field)|Change area/.test(n) && node.type === 'frame') return press(() => openMap(id, id === ids.log || id === 'Lesqj' ? 'AjkkL' : 'eLIx7'));
      if (n === 'Best Window Card') return press(() => go(ids.plan));
      if (['W0LVzV', 'T0XY8', 'oV8Th'].includes(id) && /Best Window Card/.test(trail) && n === 'Recommended window label') return { content: 'Selected time' };
      if (['W0LVzV', 'T0XY8', 'oV8Th'].includes(id) && /Best Window Card/.test(trail) && n === 'Start time') return { content: selectedWindow };
      if (['W0LVzV', 'T0XY8', 'oV8Th'].includes(id) && /Best Window Card/.test(trail) && n === 'End time') return { content: localClock(dayTime(selectedDate, selectedWindow) + duration * 60000) };
      if (['W0LVzV', 'T0XY8', 'oV8Th'].includes(id) && n === 'BT Reason') return { content: 'Selected time' };
      if (['W0LVzV', 'T0XY8', 'oV8Th'].includes(id) && (n === 'Score value' || n.startsWith('Score status') || n === 'Forecast score category')) return { content: '—' };
      if (['W0LVzV', 'T0XY8', 'oV8Th'].includes(id) && n === 'Window Note') return { content: 'Forecast score unavailable.' };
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
      if (/^Use this time/.test(n)) return press(() => { const clock = `${customHour.padStart(2, '0')}:${customMinute.padStart(2, '0')}`; if (!Number.isFinite(dayTime(selectedDate, clock))) { nativeNotice('Check the time', 'Use a valid 24-hour time.'); return; } setSelectedWindow(clock); go('oV8Th'); });
      if (id === 'oV8Th' && n === 'Start time' && content === '14:15') return { content: selectedWindow };
      if (id === 'oV8Th' && n === 'End time' && content === '14:45') {
        const end = dayTime(selectedDate, selectedWindow) + duration * 60000;
        return { content: localClock(end) };
      }
      if (savedPlan && n === 'Running time window' && /Running · saved plan/.test(trail)) {
        const end = dayTime(selectedDate, selectedWindow) + duration * 60000;
        return { content: `${selectedWindow} → ${localClock(end)}` };
      }
      if (n === 'Logged · Date filter' || /Choose date|Date selector/.test(n) && node.type === 'frame' && node.height === 44) return press(() => { const [year, month] = logDate.split('-').map(Number); setCalendarMonth({ year, month: month - 1 }); setCalendarReturn(id); go('g1lxA'); }, `Choose date: ${displayDate(logDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`);
      if (/^Open (Running|Commute) session/.test(n)) return clearedSessions ? { hidden: true } : press(() => go(ids.detail));
      if (/^Open Activity insights$|Row Comfort pattern|Activity insights (link|card)/i.test(n)) return press(() => go(ids.insights));
      if (n === 'View sessions' || n === 'View 12 runs' || /Browse.*sessions|Running sessions|Open.*sessions/i.test(n) && node.type === 'frame') return press(() => go('A5bjv2'));
      if (id === 'A5bjv2' && node.type === 'frame' && /^\w{3}, \d+ Sep ·/.test(n)) return press(() => go('LucZa'));
      if (n === 'Field Date') return press(() => { const [year, month] = logDate.split('-').map(Number); setCalendarMonth({ year, month: month - 1 }); setCalendarReturn(id); go('g1lxA'); });
      if (node.type === 'text' && n === 'Field Value' && /Field (Started|Ended)/.test(trail)) return { input: { value: /Ended/.test(trail) ? logEnd : logStart, onChangeText: /Ended/.test(trail) ? setLogEnd : setLogStart, accessibilityLabel: /Ended/.test(trail) ? 'Actual end' : 'Actual start', keyboardType: 'numbers-and-punctuation', maxLength: 5 } };
      if (node.type === 'text' && n === 'Field Value' && /Field Date/.test(trail)) return { content: displayDate(logDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) };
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
        const field = (name: string) => descendants(node).find(child => child.name === name)?.content ?? '';
        return { hidden: !match || Boolean(query && !text.includes(query.toLowerCase())), onPress: () => { setFacility({ name: field('Fac Name'), type: field('Fac Type'), distance: field('Dist Text'), address: field('Facility address'), hours: field('Status Text') }); go('ccIJ9'); } };
      }
      if (id === 'ccIJ9' && facility) {
        const originalFacility = facility.name === 'Rumah Sakit Taman Raya';
        if (!originalFacility && (n === 'Info Phone' || n === 'Info Emergency')) return { hidden: true };
        if (node.type === 'text' && n === 'Cover Title') return { content: facility.name };
        if (node.type === 'text' && n === 'Badge Text') return { content: facility.type.toUpperCase() };
        if (node.type === 'text' && n === 'Info Value' && last === 'Info Address') return { content: `${facility.address}, ${area}` };
        if (node.type === 'text' && n === 'Info Value' && last === 'Info Distance') return { content: `${facility.distance} from your location` };
        if (node.type === 'text' && n === 'Info Value' && last === 'Info Hours' && !originalFacility) return { content: facility.hours };
      }
      if (n === 'Directions Button') return press(() => nativeNotice('Peta belum tersedia', 'Fasilitas kesehatan ini masih data contoh dan belum memiliki koordinat yang terverifikasi.'));
      if (n.startsWith('Cat ') && node.type === 'frame') {
        const category = n.slice(4); return { onPress: () => setTopic(category), selected: category === topic, style: { backgroundColor: category === topic ? '#F5F5F7' : '#2C2C2E' } };
      }
      if (n === 'Cat Label') return { style: { color: last.replace('Cat ', '') === topic ? '#000000' : '#FFFFFF' } };
      if (id === ids.discover && (n.startsWith('Article ') && node.type === 'frame' && !n.includes('Text') || n === 'Cover')) {
        const featured = n === 'Cover';
        const title = descendants(node).find(child => child.name === (featured ? 'Cover Title' : 'Article Title'))?.content ?? '';
        const meta = featured ? 'Heat · 6 min read' : descendants(node).find(child => child.name === 'Article Meta')?.content ?? '';
        const category = meta.split(/[·,]/)[0].trim();
        return { hidden: topic !== 'All' && !`${nodeText(node)} ${meta}`.toLowerCase().includes(topic === 'Sun & UV' ? 'uv' : topic.toLowerCase()), onPress: () => { setArticle({ title, meta, category }); go('ElOZr'); } };
      }
      const articleUnavailable = id === 'ElOZr' && article && article.title !== 'What PM2.5 actually measures';
      if (articleUnavailable) {
        if (n === 'Nav Title') return { content: article.category };
        if (n === 'Art Title') return { content: article.title };
        if (n === 'Art Meta') return { content: article.meta };
        if (n === 'Cover') return { hidden: true };
        if (n === 'Paragraph') return node.id === 'R7gdUq' ? { content: 'This article is coming soon.' } : { hidden: true };
      }
      if (/Source Link|Article Source|Source row/.test(n) && node.type === 'frame') return press(() => void Linking.openURL('https://www.epa.gov/pm-pollution/particulate-matter-pm-basics'));
      if (n === 'Score Link' || /Open activity score/.test(content)) return press(() => go(ids.plan));

      if (n === 'Profile Head' || n === 'Row Edit profile') return press(() => go('vUiT9'));
      if (n === 'Profile Name') return { content: local.profile?.name ?? name };
      if (n === 'Profile Email') return { content: local.email ?? email };
      if (n === 'Row Active location') return press(() => { setLocationReturn(id); setQuery(''); go(ids.location); });
      if (['Row Environment priorities', 'Row Activities & usual time'].includes(n)) return press(() => go('lTfUB'));
      if (n === 'Row Activities') return press(() => go(ids.activities));
      if (n === 'Row Commute window' || n === 'Row Usual time outside') return press(() => go(ids.commute));
      if (n === 'Row Gear up preferences') return press(() => go('Lxxjx'));
      if (n === 'Row Notifications') return press(() => go('jc2Dv'));
      if (n === 'Row Home screen widget') return press(() => go('dCbA4'));
      if (n === 'Row Privacy & security' || n === 'Row Clear local data' || n === 'Row App settings') return press(() => go('B6V0UN'));
      if (n === 'Row Data sources') return press(() => nativeNotice('Data sources', 'Forecast and air quality: Open-Meteo. Official weather warnings: BMKG. Map: OpenStreetMap / OpenFreeMap. This UI uses the supplied design examples.'));
      if (n === 'Row About Aeriva') return press(() => nativeNotice('AERIVA', 'Know your environment. Plan your day.\nVersion 1.0.0'));
      if (/Log out|Logout/.test(n) && node.type === 'frame') return press(() => { sessionToken.current = null; setForecastSession(null); local.signOut(); navigation.reset({ index: 0, routes: [{ name: ids.login }] }); });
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
        else if (Platform.OS === 'web' ? globalThis.confirm(`Clear ${n.slice(4).toLowerCase()}? This change will also sync to your account.`) : false) { if (n.includes('Session')) { local.update({ sessions: [] }); setClearedSessions(true); } }
        else if (Platform.OS !== 'web') Alert.alert(`Clear ${n.slice(4).toLowerCase()}?`, 'This removes the saved data on this device and syncs the deletion to your account.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => { if (n.includes('Session')) { local.update({ sessions: [] }); setClearedSessions(true); } } }]);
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
    const extension = id === ids.home ? screens.jJqHn : id === ids.profile ? screens.P4OJQ1 : id === 'ElOZr' && (!article || article.title === 'What PM2.5 actually measures') ? screens.oybqf : id === 'B6V0UN' ? screens.FM3d3 : undefined;
    if (extension) {
      const body = extension.children?.find(child => child.name === 'Body');
      if (body) extra = <View style={{ width: '100%', gap: body.gap ?? 16, marginTop: id === ids.home ? 32 : 0 }}>{body.children?.filter(child => child.name !== 'Spacer' && !['Article Header', 'Article Image'].includes(child.name ?? '')).map(child => <NativeNode key={child.id} node={child} ancestors={[extension, body]} />)}</View>;
    }
    return <View style={{ flex: 1, paddingTop: Platform.OS === 'web' ? 0 : Math.max(58, insets.top), backgroundColor: '#000000', ...(Platform.OS === 'web' ? { borderColor: '#38383A', borderWidth: 1, borderRadius: 24, overflow: 'hidden' } : {}) }}>
      <PenScreen screenId={id} bind={bind} bottomInset={insets.bottom} extra={extra} />
      {local.syncError && id === ids.home ? <Pressable accessibilityRole="button" onPress={local.retrySync} style={{ position: 'absolute', left: 16, right: 16, bottom: 105, padding: 12, borderRadius: 12, backgroundColor: '#3B2528' }}><Text style={{ color: '#FFF', fontSize: 13 }}>{local.syncError} Tekan untuk coba lagi.</Text></Pressable> : null}
      {error && id !== ids.login && id !== 'pWky7' ? <View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, bottom: 104, padding: 12, borderRadius: 12, backgroundColor: '#2C2C2E' }}><Text style={[textStyle, { color: '#FF6482' }]}>{error}</Text></View> : null}
    </View>;
  }
  const preview = Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('screen') : null;
  if (fontError) return <SafeAreaProvider><View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', padding: 24 }}><Text style={{ color: '#FFF' }}>Font could not be loaded. Restart the app.</Text></View></SafeAreaProvider>;
  if (!loaded || !local.ready || !viewReady) return <SafeAreaProvider><StatusBar style="light" /><View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#F5F5F7" /></View></SafeAreaProvider>;
  const initial = preview && screens[preview] ? preview : ids.login;
  return <SafeAreaProvider><StatusBar style="light" />
    <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 390 : undefined, alignSelf: 'center', backgroundColor: '#000000' }}>
      <NavigationContainer theme={DarkTheme}>
        <Stack.Navigator initialRouteName={initial} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' }, animation: reducedMotion ? 'none' : 'fade', animationDuration: 200 }}>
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
