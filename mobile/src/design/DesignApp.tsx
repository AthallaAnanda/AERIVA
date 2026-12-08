import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Platform, ScrollView, Share, Text, Vibration, View } from 'react-native';
import { DarkTheme, NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError, authenticate, demoMode, forecastDay, referenceAreas, validateSignIn } from '../ApiService';
import { defaults, dayTime, localClock, localDay, minutes, sessionError, toggle as toggleItem } from '../domain';
import type { PlannedActivity, Preferences, Sensitivity, Session } from '../domain';
import type { Activity, UserSession } from '../ApiService';
import { useLocalProfile } from '../local';
import { NativeNode, PenScreen, descendants, hasPenPanel, nodeText, screens } from './PenNative';
import type { BindNode, NodeBinding, PenNode } from './PenNative';
import { PanelLayer } from './PanelLayer';
import { forecastBinding, forecastScreens, useLiveForecast } from './liveForecast';
import { CourtButton, CourtFacilities, CourtFacilityDetail } from './CourtFacilities';
import { activityNames, clockRange, dateLabel, dayMs, plansForDay, planScore, suggestedTimes } from './activityFlow';
import { articles } from './referenceContent';

type Routes = Record<string, { facilityId: string } | undefined>;
const Stack = createNativeStackNavigator<Routes>();
type Navigation = NativeStackNavigationProp<Routes>;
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
const defaultArea = 'Kebayoran Baru, Jakarta Selatan';
const tabScreens: Record<string, string> = { 'Tab Home': ids.home, 'Tab Journal': ids.upcoming, 'Tab Facilities': ids.facilities, 'Tab Discover': ids.discover, 'Tab Profile': ids.profile };
const onboarding = [ids.intro, ids.location, ids.sensitivity, ids.activities, ids.commute, ids.summary];
const activityLabels: Record<string, Activity> = { Running: 'Lari', Cycling: 'Bersepeda', Walking: 'Jalan kaki', Commute: 'Perjalanan harian' };
const sensitivityChoices = {
  'Air pollution or dust': 'air', 'Heat discomfort': 'heat', 'Sun and UV': 'uv',
} as const;
const onboardingActivities: Record<string, Activity> = {
  Walking: 'Jalan kaki', 'Running / jogging': 'Lari', Cycling: 'Bersepeda', 'Daily commuting': 'Perjalanan harian',
};
const planScreens = new Set([ids.plan, 'T0XY8', 'oV8Th', 'xXRNA', 'LFKZH', 'T7Ejq', 'ua08u', 'MtzwC', 'Lxxjx', 'eLIx7', 'CMm5S']);
const loggedScreens = new Set([ids.logged, 'V8kYRc', 'F1oIqb', 'gH8xb', 'T4Kkm', 'g1lxA']);
const upcomingScreens = new Set([ids.upcoming, 'zFkNe', 'JpEOA', 'Ud8wg', 'eps0R']);
const sessionScreens = new Set([ids.detail, ids.savedCheckin, ids.checkin, 'oUgkc', 'ZJv5Q', 'LucZa', 'N7AAx', 'Lkzmx', 'G2saI', 'm7j7z', 'w5A3t']);
const planRow = descendants(screens[ids.upcoming]).find(node => node.id === 'Omdvt')!;
const routineRow = descendants(screens.JpEOA).find(node => node.id === 'uhYHy')!;
const sessionRow = descendants(screens[ids.logged]).find(node => node.id === 'KygeA')!;
const historyRow = descendants(screens.A5bjv2).find(node => node.id === 'B5bek6')!;
const calendarCell = descendants(screens.g1lxA).find(node => node.id === 'I1oc1V')!;
const calendarWeek = descendants(screens.g1lxA).find(node => node.id === 'wSwvQ')!;
const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const areaCity = (area: string) => area.includes('Bandung') ? 'Bandung' as const
  : area.includes('Surabaya') ? 'Surabaya' as const : 'Jakarta' as const;
const referenceRow = descendants(screens[ids.location]).find(node => node.id === 'rQOro')!;
const referenceFacilities = (screens[ids.facilities].children?.find(node => node.name === 'Body')?.children ?? [])
  .filter(node => node.name?.startsWith('Facility ')).map(node => {
    const field = (name: string) => descendants(node).find(child => child.name === name)?.content ?? '';
    return { id: node.id, name: field('Fac Name'), type: field('Fac Type'), address: field('Facility address') };
  });
const matchesFacility = (facility: typeof referenceFacilities[number], filter: string, query: string) =>
  (filter === 'All' || facility.type.toLowerCase().includes(filter === 'Puskesmas' ? 'community health' : filter.toLowerCase()))
  && `${facility.name} ${facility.type} ${facility.address}`.toLowerCase().includes(query.trim().toLowerCase());
const ratingName = (rating?: string) => rating === 'Nyaman' ? 'Comfortable' : rating === 'Kurang nyaman' ? 'Uncomfortable' : rating ? 'Neutral' : 'No check-in';
const recordNode = (template: PenNode, name: string): PenNode => ({ ...template, name, id: name });
const fonts = {
  SFProText400: require('../../assets/pen/SFPro-Text-400.ttf'), SFProText500: require('../../assets/pen/SFPro-Text-500.ttf'),
  SFProText600: require('../../assets/pen/SFPro-Text-600.ttf'), SFProText700: require('../../assets/pen/SFPro-Text-700.ttf'),
  SFProDisplay400: require('../../assets/pen/SFPro-Display-400.ttf'), SFProDisplay500: require('../../assets/pen/SFPro-Display-500.ttf'),
  SFProDisplay600: require('../../assets/pen/SFPro-Display-600.ttf'), SFProDisplay700: require('../../assets/pen/SFPro-Display-700.ttf'),
};
const textStyle = { fontFamily: 'SFProText400', color: '#A1A1A6', fontSize: 14 };
const fixtureDate = '2026-09-24';
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const gearItems: Record<string, string> = {
  'Item Water bottle': 'water', 'Item Sunglasses': 'hat', 'Item Light, quick-dry top': 'light_clothing',
  'Item Umbrella': 'rain_protection', 'Item Consider a mask': 'mask',
};
const gearReasons: Record<string, string> = {
  water: 'Bring water if you will be outdoors.', hat: 'Helps protect your eyes from bright sunlight.',
  light_clothing: 'Consider breathable clothing for the activity.', rain_protection: 'Consider rain protection if showers are forecast.',
  mask: 'Optional for dusty or polluted areas.',
};
const emptyCommute = { departStart: '', departEnd: '', returnStart: '', returnEnd: '' };
const commuteFields = {
  FKUMZ: ['departStart', 'Morning start'], CSmt3: ['departEnd', 'Morning end'],
  ksZct: ['returnStart', 'Evening start'], HqFTP: ['returnEnd', 'Evening end'],
} as const;
const commuteRange = (start?: string, end?: string) => start && end ? `${start}–${end} WIB` : null;

export default function DesignApp() {
  const [loaded, fontError] = useFonts(fonts);
  const local = useLocalProfile();
  const navigator = useNavigationContainerRef<Routes>();
  const [session, setSession] = useState<UserSession | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [email, setEmail] = useState(demoMode ? 'rani@aeriva.app' : '');
  const [name, setName] = useState(demoMode ? 'Rani Prameswari' : '');
  const [password, setPassword] = useState(demoMode ? 'Aeriva24' : '');
  const [confirm, setConfirm] = useState(demoMode ? 'Aeriva24' : '');
  const [visiblePassword, setVisiblePassword] = useState(false);
  const [error, setError] = useState('');
  const [area, setArea] = useState(defaultArea);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [topic, setTopic] = useState('All');
  const [articleId, setArticleId] = useState<keyof typeof articles>('Article What PM2.5 actually measures');
  const [referenceFacility, setReferenceFacility] = useState(referenceFacilities[0]);
  const [selectedDay, setSelectedDay] = useState(24);
  const [forecastOffset, setForecastOffset] = useState(0);
  const forecast = useLiveForecast(session?.token, area, forecastDay(forecastOffset));
  const [focusedRoute, setFocusedRoute] = useState('');
  const [planOffset, setPlanOffset] = useState(0);
  const [upcomingOffset, setUpcomingOffset] = useState(0);
  const [planArea, setPlanArea] = useState(area);
  const [sessionArea, setSessionArea] = useState(area);
  const [pendingArea, setPendingArea] = useState(area);
  const [areaQuery, setAreaQuery] = useState('');
  const [locating, setLocating] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PlannedActivity>();
  const [activePlanId, setActivePlanId] = useState<string>();
  const [loggingPlan, setLoggingPlan] = useState<PlannedActivity>();
  const [calendarMonth, setCalendarMonth] = useState(() => `${localDay().slice(0, 7)}-01`);
  const [loggedDay, setLoggedDay] = useState(() => localDay());
  const [insightsActivity, setInsightsActivity] = useState<Activity>('Lari');
  const planForecast = useLiveForecast(planScreens.has(focusedRoute) ? session?.token : undefined, planArea, forecastDay(planOffset));
  const [selectedActivity, setSelectedActivity] = useState('Running');
  const [duration, setDuration] = useState(30);
  const [routineStart, setRoutineStart] = useState('07:00');
  const [selectedWindow, setSelectedWindow] = useState(demoMode ? '10:30' : '');
  const [customHour, setCustomHour] = useState('14');
  const [customMinute, setCustomMinute] = useState('15');
  const [logStart, setLogStart] = useState('11:04');
  const [logEnd, setLogEnd] = useState('11:32');
  const [logDate, setLogDate] = useState(demoMode ? fixtureDate : localDay());
  const [comfort, setComfort] = useState('Neutral');
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [clearedSessions, setClearedSessions] = useState(false);
  const [savedSessionId, setSavedSessionId] = useState<string>();
  const [savedPlan, setSavedPlan] = useState(false);
  const [calendarReturn, setCalendarReturn] = useState(ids.logged);
  const [areaReturn, setAreaReturn] = useState(ids.log);
  const [pickerReturn, setPickerReturn] = useState(ids.plan);
  const [viewReady, setViewReady] = useState(false);
  const [commuteDraft, setCommuteDraft] = useState(emptyCommute);
  const [commuteError, setCommuteError] = useState('');
  const [choice, setChoice] = useState<{ title: string; options: string[]; pick: (value: string) => void } | { title: string; message: string }>();
  const dismissChoice = () => setChoice(undefined);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const timer = setTimeout(() => {
      if (navigator.isReady() && navigator.getCurrentRoute()?.name === 'UT7O6') {
        navigator.resetRoot({ index: 0, routes: [{ name: demoMode && local.hasPreferences('rani@aeriva.app') ? ids.home : ids.login }] });
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [navigator, loaded, local.ready, viewReady]);

  useEffect(() => {
    void AsyncStorage.getItem('aeriva:design-preferences:v1').then(saved => {
      if (saved) {
        const value = JSON.parse(saved);
        if (demoMode && typeof value.area === 'string') setArea(value.area);
        if (value.checked && typeof value.checked === 'object') setChecked(value.checked);
      }
    }).catch(() => undefined).finally(() => setViewReady(true));
  }, []);
  useEffect(() => {
    if (viewReady) void AsyncStorage.setItem('aeriva:design-preferences:v1', JSON.stringify({ area, checked })).catch(() => undefined);
  }, [area, checked, viewReady]);
  useEffect(() => {
    if (!session) return;
    const expiry = setTimeout(() => {
      setSession(null);
      setError('Your session has ended. Log in again.');
      if (navigator.isReady()) navigator.resetRoot({ index: 0, routes: [{ name: ids.login }] });
    }, Math.max(0, session.expiresAt - Date.now()));
    return () => clearTimeout(expiry);
  }, [session, navigator]);

  const toggle = (key: string, initial = false) => setChecked(current => ({ ...current, [key]: !(current[key] ?? initial) }));
  function renderScreen(id: string, navigation: Navigation, insets: Insets, facilityId?: string) {
    const go = (target: string) => { setError(''); navigation.navigate(target); };
    const signedIn = demoMode ? Boolean(local.email) : Boolean(session);
    const back = () => {
      if (signingIn) return;
      setError('');
      navigation.canGoBack() ? navigation.goBack() : go(signedIn ? ids.home : ids.login);
    };
    const signOut = () => {
      local.signOut();
      setSession(null);
      setError('');
      navigation.reset({ index: 0, routes: [{ name: ids.login }] });
    };
    if (id === 'courtFacility') return session && facilityId ? <CourtFacilityDetail
      key={facilityId} id={facilityId} token={session.token} signInAgain={signOut} back={back}
      top={insets.top} bottom={insets.bottom} /> : null;
    const healthcarePreview = id === 'healthcareReference';
    const editingUsualTime = id === 'usualTimeSettings';
    const editingCommute = id === 'commuteSettings' || editingUsualTime;
    const editingLocation = id === 'locationSettings';
    const editingActivities = id === 'activitySettings';
    const sessionForm = [ids.log, 'Lesqj', 'pWky7'].includes(id);
    const prefs = local.profile?.preferences;
    const article = articles[articleId];
    const chosenSensitivity = Object.entries(sensitivityChoices).flatMap(([label, key]) => checked[`Option ${label}`] ? [key] : []);
    const chosenActivities = descendants(screens[ids.activities]).filter(node =>
      node.type === 'frame' && node.name?.startsWith('Chip ') && !node.name.endsWith('Row') && checked[node.name])
      .map(node => node.name!.slice(5));
    const publicFacilities = !demoMode && id === ids.facilities && session;
    const bindForecast = !demoMode && forecastScreens.has(id) ? forecastBinding(id, forecast, forecastOffset, offset => {
      if (forecast.error?.status === 401) signOut();
      else if (forecastOffset === offset) forecast.reload();
      else setForecastOffset(offset);
    }, prefs) : undefined;
    const today = localDay();
    const planDay = localDay(Date.parse(forecastDay(planOffset)));
    const upcomingDay = localDay(Date.parse(forecastDay(upcomingOffset)));
    const nextPlan = Array.from({ length: 7 }, (_, index) => plansForDay(local.profile, localDay(Date.now() + index * dayMs)))
      .flat().find(plan => plan.start >= Date.now());
    const currentPlans = plansForDay(local.profile, upcomingDay);
    const selectedPlan = currentPlans.find(plan => plan.id === activePlanId);
    const dailySessions = (local.profile?.sessions ?? []).filter(item => localDay(item.start) === loggedDay).sort((a, b) => b.start - a.start);
    const recentSessions = (local.profile?.sessions ?? []).filter(item => item.activity === insightsActivity &&
      localDay(item.start) >= localDay(Date.now() - 29 * dayMs)).sort((a, b) => b.start - a.start);
    const selectedSession = local.profile?.sessions.find(item => item.id === savedSessionId);
    const selectedKind = activityLabels[selectedActivity] ?? 'Aktivitas luar ruang';
    const usableForecast = planForecast.loading || planForecast.error ? undefined : planForecast.data;
    const candidates = !demoMode && planScreens.has(id) ? suggestedTimes(usableForecast, planDay, duration, selectedKind, prefs?.sensitivity ?? []) : [];
    const plannedStart = selectedWindow ? dayTime(planDay, selectedWindow) : candidates[0]?.start ?? NaN;
    const plannedScore = planScore(usableForecast, plannedStart, plannedStart + duration * 60000, selectedKind, prefs?.sensitivity ?? []);
    const customStart = dayTime(planDay, `${customHour.padStart(2, '0')}:${customMinute.padStart(2, '0')}`);
    const customScore = planScore(usableForecast, customStart, customStart + duration * 60000, selectedKind, prefs?.sensitivity ?? []);
    const bindPlanDate = !demoMode && planScreens.has(id) ? forecastBinding(id, planForecast, planOffset, offset => {
      setSelectedWindow(''); setPlanOffset(offset);
    }, prefs) : undefined;
    const choose = (title: string, options: string[], pick: (value: string) => void) => {
      setChoice({ title, options, pick });
    };
    const notice = (title: string, message: string) => setChoice({ title, message });
    const finishSetup = () => {
      local.update({ preferences: { ...defaults, ...commuteDraft, city: areaCity(area), area,
        activity: demoMode ? activityLabels[selectedActivity] ?? 'Lari' : onboardingActivities[chosenActivities[0]] ?? 'Aktivitas luar ruang',
        sensitivity: demoMode ? ['air', 'heat'] : chosenSensitivity, activities: chosenActivities } });
      navigation.reset({ index: 0, routes: [{ name: ids.home }] });
    };
    const openLocation = () => {
      setAreaQuery(''); setPendingArea(area); go('locationSettings');
    };
    const locate = async () => {
      if (locating) return;
      setLocating(true);
      try {
        const location = await import('expo-location');
        const permission = await location.requestForegroundPermissionsAsync();
        if (!permission.granted) {
          if (editingLocation) setError('Location access is off. Search for an area instead.');
          else go('b0dXO');
          return;
        }
        const { coords } = await location.getCurrentPositionAsync({ accuracy: location.Accuracy.Balanced });
        const distance = ({ lat, lon }: { lat: number; lon: number }) => Math.hypot(coords.latitude - lat, coords.longitude - lon);
        const [nearest, point] = Object.entries(referenceAreas).sort((a, b) => distance(a[1]) - distance(b[1]))[0];
        if (distance(point) > 0.3) { setError('No supported area nearby. Choose an area manually.'); return; }
        if (editingLocation) setPendingArea(nearest); else setArea(nearest);
      } catch {
        setError('Location could not be read. Choose an area manually.');
      } finally {
        setLocating(false);
      }
    };
    const editCommute = (usualTime = false) => {
      setCommuteError('');
      setCommuteDraft(usualTime ? { ...emptyCommute, departStart: prefs?.activeStart ?? '', departEnd: prefs?.activeEnd ?? '' } : {
        departStart: prefs?.departStart ?? '', departEnd: prefs?.departEnd ?? '',
        returnStart: prefs?.returnStart ?? '', returnEnd: prefs?.returnEnd ?? '',
      });
      go(usualTime ? 'usualTimeSettings' : 'commuteSettings');
    };
    const saveCommute = () => {
      for (const [start, end] of [[commuteDraft.departStart, commuteDraft.departEnd], [commuteDraft.returnStart, commuteDraft.returnEnd]]) {
        if (!start && !end) continue;
        const from = minutes(start), to = minutes(end);
        if (from === null || to === null || from >= to) {
          setCommuteError('Use HH:MM and enter an end time after the start, or leave both fields empty.');
          return;
        }
      }
      if (editingCommute) {
        const windows = editingUsualTime ? { activeStart: commuteDraft.departStart, activeEnd: commuteDraft.departEnd } : commuteDraft;
        local.update(current => ({ preferences: { ...(current.preferences ?? defaults), ...windows } }));
        back();
      } else go(ids.summary);
    };
    const signIn = async () => {
      if (signingIn) return;
      const invalid = validateSignIn(email, password);
      const registering = id === ids.register;
      if (invalid || (registering && (!name.trim() || confirm !== password))) {
        setError(invalid?.message ?? 'Enter your name and confirm your password.');
        return;
      }
      if (!demoMode && registering && password.length < 12) {
        setError('Use at least 12 characters for your password.');
        return;
      }
      const account = email.trim().toLowerCase();
      if (demoMode) {
        local.signIn(account, name.trim());
        go(registering || !local.profile?.preferences ? ids.intro : ids.home);
        return;
      }
      setSigningIn(true);
      setError('');
      try {
        const user = await authenticate(account, password, registering ? name.trim() : undefined);
        local.signIn(user.email, user.name);
        setArea(local.savedArea(user.email) ?? defaultArea);
        setForecastOffset(0); setUpcomingOffset(0); setActivePlanId(undefined); setSavedPlan(false);
        setLoggedDay(localDay()); setSavedSessionId(undefined);
        setCommuteDraft(emptyCommute);
        setCommuteError('');
        setChecked(current => Object.fromEntries(Object.entries(current).filter(([key]) => !/^(Option |Chip )/.test(key))));
        setSession(user);
        setEmail(user.email);
        setName(user.name);
        setPassword('');
        setConfirm('');
        setVisiblePassword(false);
        navigation.reset({ index: 0, routes: [{ name: local.hasPreferences(user.email) ? ids.home : ids.intro }] });
      } catch (failure) {
        setError(failure instanceof ApiError ? failure.message : 'Could not log in. Try again.');
      } finally {
        setSigningIn(false);
      }
    };
    const savePlan = () => {
      if (!demoMode) {
        if (!Number.isFinite(plannedStart) || plannedStart < Date.now()) {
          setError('Choose a future time before saving.'); return;
        }
        const updated: PlannedActivity = {
          id: editingPlan?.id ?? `plan-${Date.now()}`, activity: selectedKind,
          start: plannedStart, end: plannedStart + duration * 60000, city: areaCity(planArea), area: planArea,
        };
        local.update(current => ({ plans: [...(current.plans ?? []).filter(plan => plan.id !== updated.id), updated] }));
        setSavedPlan(true); setUpcomingOffset(planOffset); setEditingPlan(undefined);
        navigation.reset({ index: 0, routes: [{ name: ids.upcoming }] });
        return;
      }
      const date = `2026-09-${String(selectedDay).padStart(2, '0')}`;
      const start = dayTime(date, selectedWindow);
      if (!Number.isFinite(start)) { setError('Choose a valid time.'); return; }
      local.update(current => ({ plans: [...(current.plans ?? []), { id: String(Date.now()), activity: activityLabels[selectedActivity] ?? 'Lari', start, end: start + duration * 60000, city: area.includes('Bandung') ? 'Bandung' : 'Jakarta' }] }));
      setSavedPlan(true); go(ids.upcoming);
    };
    const saveSession = () => {
      const start = dayTime(logDate, logStart), end = dayTime(logDate, logEnd);
      const invalid = sessionError(start, end, local.profile?.sessions ?? []);
      if (invalid) { setError(invalid); return; }
      const sessionId = String(Date.now());
      const recordedArea = demoMode ? area : sessionArea;
      local.update(current => ({ sessions: [...current.sessions, {
        id: sessionId, activity: activityLabels[selectedActivity] ?? 'Aktivitas luar ruang', city: areaCity(recordedArea),
        area: recordedArea, planId: loggingPlan?.id, start, end, exposure: null,
      }] }));
      setLoggedDay(logDate);
      if (!demoMode && Platform.OS !== 'web' && local.profile?.haptics) Vibration.vibrate(30);
      setSavedSessionId(sessionId);
      if (!demoMode && local.profile?.askForCheckIns) {
        setComfort('Neutral'); setError('');
        navigation.reset({ index: 1, routes: [{ name: ids.logged }, { name: ids.checkin }] });
      } else go(ids.logged);
    };
    const saveCheckin = () => {
      const rating = comfort === 'Comfortable' ? 'Nyaman' : comfort === 'Uncomfortable' ? 'Kurang nyaman' : 'Cukup';
      local.update(current => ({ sessions: current.sessions.map(session => session.id === savedSessionId ? {
        ...session, checkIn: { rating, tags: session.checkIn?.tags ?? [], levels: session.checkIn?.levels ?? (demoMode ? { air: 1, heat: 2, uv: 3, rain: 0 } : {}) },
      } : session) }));
      go(ids.savedCheckin);
    };
    const startPlan = (plan?: PlannedActivity) => {
      setEditingPlan(plan); setPlanArea(plan?.area ?? area);
      setPlanOffset(plan ? Math.round((Date.parse(localDay(plan.start)) - Date.parse(today)) / dayMs)
        : id === ids.home ? forecastOffset : upcomingOffset);
      setSelectedWindow(plan ? localClock(plan.start) : '');
      if (plan) { setSelectedActivity(activityNames[plan.activity]); setDuration((plan.end - plan.start) / 60000); }
      else { setSelectedActivity(activityNames[prefs?.activity ?? 'Aktivitas luar ruang']); setDuration(30); }
      go(plan ? 'oV8Th' : ids.plan);
    };
    const startLog = (plan?: PlannedActivity) => {
      setLoggingPlan(plan); setSessionArea(plan?.area ?? area);
      const end = plan?.end ?? Date.now();
      setLogDate(localDay(plan?.start ?? end));
      setLogEnd(localClock(end));
      setLogStart(localClock(plan?.start ?? Math.max(end - 30 * 60000, dayTime(localDay(end), '00:00'))));
      setSelectedActivity(activityNames[plan?.activity ?? prefs?.activity ?? 'Aktivitas luar ruang']);
      go(plan ? 'Lesqj' : ids.log);
    };
    const openSession = (item: Session) => {
      setSavedSessionId(item.id);
      go(item.checkIn ? ids.savedCheckin : 'ZJv5Q');
    };
    const openCheckIn = (editing = false) => {
      if (!selectedSession && !demoMode) return;
      setComfort(selectedSession?.checkIn ? ratingName(selectedSession.checkIn.rating) : 'Neutral');
      go(editing ? 'N7AAx' : ids.checkin);
    };
    const openCalendar = (target: string, day: string) => {
      setCalendarReturn(target); setCalendarMonth(`${day.slice(0, 7)}-01`); go('g1lxA');
    };
    const openLink = (url: string) => {
      void Linking.openURL(url).catch(() => setError('The link could not be opened.'));
    };
    const exportProfile = async () => {
      if (!local.profile) return;
      const message = JSON.stringify(local.profile, null, 2);
      try {
        if (Platform.OS === 'web') {
          const url = URL.createObjectURL(new Blob([message], { type: 'application/json' }));
          const link = document.createElement('a');
          link.href = url;
          link.download = 'aeriva-local-data.json';
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } else await Share.share({ title: 'AERIVA local data', message });
      } catch {
        setError('Local data could not be exported.');
      }
    };
    const press = (onPress: () => void, label?: string): NodeBinding => ({ onPress, label });
    const selectStyle = (selected: boolean) => ({ backgroundColor: selected ? '#F5F5F7' : '#2C2C2E', borderColor: selected ? '#F5F5F7' : '#38383A' });
    const bind: BindNode = (node, ancestors) => {
      const n = node.name ?? '';
      const content = node.content ?? '';
      const trail = ancestors.map(parent => parent.name ?? '').join('/');
      const last = ancestors.at(-1)?.name ?? '';
      const combined = `${trail}/${n}`;
      if (publicFacilities && last === 'Body') return { hidden: true };
      const forecastValue = bindForecast?.(node, ancestors);
      if (forecastValue) return forecastValue;
      if (!demoMode && signedIn) {
        const mapPicker = ['eLIx7', 'AjkkL', 'hXlRH'].includes(id);
        const locationForm = [ids.location, 'b0dXO'].includes(id) || editingLocation;
        const pickingArea = mapPicker || editingLocation;
        if (locationForm || mapPicker) {
          const matches = Object.keys(referenceAreas).filter(item => item.toLowerCase().includes(areaQuery.trim().toLowerCase()));
          const value = pickingArea ? pendingArea : area;
          const selectArea = (chosen: string) => { if (pickingArea) setPendingArea(chosen); else setArea(chosen); setAreaQuery(''); setError(''); };
          const list = () => matches.length ? matches.map(item => <NativeNode key={item}
            node={recordNode(referenceRow, `area-row:${item}`)} ancestors={[...ancestors, node]} />)
            : <Text style={textStyle}>No matching areas.</Text>;
          if (n === 'Search Value') return { input: {
            value: areaQuery, placeholder: 'Search a city or district', accessibilityLabel: 'Search a city or district',
            autoCorrect: false, onChangeText: setAreaQuery, onSubmitEditing: () => { if (matches.length === 1) selectArea(matches[0]); },
          } };
          if (locationForm && n === 'Recent locations') return { children: list() };
          if (mapPicker && n === 'Header controls') return { children: <>
            {node.children?.filter(child => !child.name?.startsWith('Results matching')).map(child =>
              <NativeNode key={child.id} node={child} ancestors={[...ancestors, node]} />)}
            {areaQuery.trim() ? <View style={{ backgroundColor: '#1C1C1E', width: '100%', borderRadius: 12, paddingHorizontal: 12 }}>
              <ScrollView style={{ maxHeight: 176 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                {list()}
              </ScrollView>
            </View> : null}
          </> };
          const rowArea = [node, ...ancestors].find(item => item.name?.startsWith('area-row:'))?.name?.slice(9);
          if (rowArea) {
            const [city, district] = rowArea.split(', ');
            if (n.startsWith('area-row:')) return { ...press(() => selectArea(rowArea), rowArea), selected: rowArea === value };
            if (n.startsWith('City ')) return { content: city };
            if (n.startsWith('Area ')) return { content: district };
          }
          if (n === 'GPS Option') return id === 'b0dXO' ? press(() => {
            if (Platform.OS !== 'web') void Linking.openSettings();
          }, 'Open device settings') : press(() => void locate(), 'Use my current location');
          if (n === 'GPS Sub' && id !== 'b0dXO') return { content: locating ? 'Finding your nearest supported area…' : value };
          if (locationForm && n === 'Button Continue') return press(() => {
            setAreaQuery('');
            if (editingLocation) {
              setArea(pendingArea);
              local.update(current => ({ preferences: { ...(current.preferences ?? defaults), area: pendingArea, city: areaCity(pendingArea) } }));
              back();
            } else go(ids.sensitivity);
          }, editingLocation ? 'Save location' : 'Continue');
          if (id === 'b0dXO' && n === 'Area sentuh Skip') return press(() => go(ids.sensitivity), 'Skip');
          if (editingLocation && n === 'Step Label') return { content: 'LOCATION SETTINGS' };
          if (editingLocation && n === 'Progress') return { hidden: true };
          if (editingLocation && n === 'Area sentuh Skip') return press(back, 'Cancel');
          if (editingLocation && n === 'Skip') return { content: 'Cancel' };
          if (editingLocation && n === 'Button Label' && content === 'Continue') return { content: 'Save location' };
          if (mapPicker && n === 'Confirm area and return') return press(() => {
            if (['Iclfq', 'Lesqj', 'pWky7'].includes(areaReturn)) setSessionArea(pendingArea);
            else { setPlanArea(pendingArea); setSelectedWindow(''); }
            setAreaQuery(''); back();
          }, 'Use this area');
          if (mapPicker && n === 'Map instructions') return { content: 'Search for a supported district. Map is an area reference.' };
          if (mapPicker && n === 'Center on selected area') return press(() => choose('Area', Object.keys(referenceAreas), selectArea), 'Choose a district');
          if (mapPicker && value !== defaultArea && ['Approximate selected district', 'Selected area center'].includes(n)) return { hidden: true };
          if (mapPicker && node.type === 'text' && last === 'Selected district and city' && (n === 'District' || n === 'City')) {
            return { content: n === 'City' ? value.split(', ').at(-1) : value.split(', ')[0] };
          }
        }
        if (id === ids.summary && n === 'Summary Value') {
          if (last === 'Summary Location') return { content: area };
          if (last === 'Summary Sensitivities') return { content: Object.keys(sensitivityChoices).filter(label => checked[`Option ${label}`]).join(', ') || 'Not set' };
          if (last === 'Summary Activities') return { content: chosenActivities.join(', ') || 'Not set' };
        }
        if (id === ids.sensitivity || id === 'lTfUB') {
          const item = [node, ...ancestors].find(entry => /^(Option|Pri) /.test(entry.name ?? '') &&
            /Air pollution or dust|Heat discomfort|Sun and UV|No specific preference/.test(entry.name ?? ''));
          if (item) {
            const label = item.name!.replace(/^(Option|Pri) /, '');
            const key = sensitivityChoices[label as keyof typeof sensitivityChoices] as Sensitivity | undefined;
            const selected = id === ids.sensitivity ? (key ? Boolean(checked[`Option ${label}`]) : chosenSensitivity.length === 0)
              : key ? Boolean(prefs?.sensitivity?.includes(key)) : !prefs?.sensitivity?.length;
            if (item === node) return {
              selected, label, onPress: () => {
                if (id === ids.sensitivity) {
                  if (key) toggle(`Option ${label}`);
                  else setChecked(current => Object.fromEntries(Object.entries(current).filter(([name]) => !name.startsWith('Option '))));
                } else local.update(current => {
                  const preferences = current.preferences ?? defaults;
                  const sensitivity = key ? (selected ? preferences.sensitivity.filter(value => value !== key) : [...preferences.sensitivity, key]) : [];
                  return { preferences: { ...preferences, sensitivity } };
                });
              }, ...(id === ids.sensitivity ? { style: { borderColor: selected ? '#F5F5F7' : '#38383A' } } : {}),
            };
            if (n === 'Checkbox' || n === 'Check') return { style: { backgroundColor: selected ? '#F5F5F7' : 'transparent' },
              children: selected ? <LucideCheck /> : null };
          }
        }
        if (id === ids.activities || editingActivities) {
          const chip = [node, ...ancestors].find(entry => entry.name?.startsWith('Chip ') && !entry.name.endsWith('Row'));
          if (chip) {
            const selected = Boolean(checked[chip.name!]);
            if (chip === node) return { ...press(() => toggle(chip.name!), chip.name!.slice(5)), selected,
              style: { borderColor: selected ? '#F5F5F7' : '#38383A' } };
            if (n === 'Selected' || n === 'Not selected') return { style: { backgroundColor: selected ? '#F5F5F7' : 'transparent' },
              children: selected ? <LucideCheck /> : null };
          }
          if (editingActivities && n === 'Progress') return { hidden: true };
          if (editingActivities && n === 'Step Label') return { content: 'ACTIVITY SETTINGS' };
          if (editingActivities && n === 'Button Skip') return press(back, 'Cancel');
          if (editingActivities && n === 'Skip') return { content: 'Cancel' };
          if (editingActivities && n === 'Button Continue') return press(() => {
            local.update(current => ({ preferences: { ...(current.preferences ?? defaults),
              activity: onboardingActivities[chosenActivities[0]] ?? 'Aktivitas luar ruang', activities: chosenActivities } }));
            back();
          }, 'Save activities');
          if (editingActivities && n === 'Button Label') return { content: 'Save activities' };
        }
        if (n === 'Row Activities' || n === 'Row Activities & usual time') return press(() => {
          setChecked(current => ({
            ...Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith('Chip '))),
            ...Object.fromEntries((prefs?.activities ?? []).map(name => [`Chip ${name}`, true])),
          }));
          go('activitySettings');
        }, 'Activities');
        if (n === 'Row Usual time outside') return press(() => editCommute(true), 'Usual time outside');
        if (n === 'Row Sub' && /\/Row (Activities|Activities & usual time)\//.test(combined)) return { content: prefs?.activities?.join(', ') || 'Not set' };
        if (n === 'Row Sub' && /\/Row Usual time outside\//.test(combined)) return { content: commuteRange(prefs?.activeStart, prefs?.activeEnd) ?? 'Not set' };
        if (n === 'Row Sub' && /\/Row Active location\//.test(combined)) return { content: area };
        if (n === 'Row Sub' && /\/Row Environment priorities\//.test(combined)) return { content: Object.entries(sensitivityChoices)
          .filter(([, key]) => prefs?.sensitivity?.includes(key)).map(([label]) => label).join(', ') || 'Not set' };
        if (n === 'Row Sub' && /\/Row Gear up preferences\//.test(combined)) return { content: `${local.profile?.hiddenGear?.length ?? 0} items hidden` };
        if (n === 'Row Sub' && /\/Row Edit profile\//.test(combined)) return { content: 'Display name on this device' };
        if (id === 'lTfUB' && /\/Row Use my pattern to weight scores\//.test(combined)) {
          if (n === 'Toggle') return { hidden: true };
          if (n === 'Row Sub') return { content: 'Historical conditions are not available in this release.' };
        }
        if (id === 'lTfUB' && n === 'Toggle' && /\/Row Comfort check-ins\//.test(combined)) {
          const selected = Boolean(local.profile?.askForCheckIns);
          return { onPress: () => local.update({ askForCheckIns: !selected }), label: 'Ask after each session',
            selected, style: { backgroundColor: selected ? '#F5F5F7' : '#38383A', justifyContent: selected ? 'flex-end' : 'flex-start' } };
        }
        if (n === 'Row Active location' || n === 'Location Row') return press(openLocation, 'Choose forecast area');
        if ((n.startsWith('Planned area ·') || n === 'Change area button') && node.type === 'frame') return press(() => {
          setAreaReturn(id); setPendingArea(sessionForm ? sessionArea : planArea); setAreaQuery('');
          go(sessionForm ? 'AjkkL' : 'eLIx7');
        }, 'Change area');
        if (n === 'Planned area value') return { content: planArea };
        const isPlanDate = [node, ...ancestors].some(item => /^Select \w+ \d+ September 2026$/.test(item.name ?? ''));
        if (isPlanDate && bindPlanDate) return bindPlanDate(node, ancestors);
        if (isPlanDate && upcomingScreens.has(id)) return forecastBinding(id, { loading: false }, upcomingOffset,
          offset => { setUpcomingOffset(offset); setSavedPlan(false); })(node, ancestors);

        if (id === ids.home && n.startsWith('Open Running plan')) return nextPlan
          ? press(() => {
            setActivePlanId(nextPlan.id);
            setUpcomingOffset(Math.round((Date.parse(localDay(nextPlan.start)) - Date.parse(today)) / dayMs));
            go('zFkNe');
          }, `Open ${activityNames[nextPlan.activity]} plan`) : {};
        if (n === 'Plan activity action') return press(() => go('eps0R'), 'Plan');
        if (node.type === 'frame' && (id === ids.home && n.startsWith('Plan activity ·') || /One-time plan|One time plan/i.test(n))) {
          return press(() => startPlan(), 'Plan activity');
        }
        if (n === 'Add session') return press(() => startLog(), 'Log');
        if (n === 'Upcoming tab') return press(() => { setSavedPlan(false); go(ids.upcoming); }, 'Upcoming');
        if (n === 'Weekly routine') return press(() => {
          setPlanArea(area); setSelectedActivity(activityNames[prefs?.activity ?? 'Aktivitas luar ruang']); setDuration(30);
          setRoutineStart('07:00'); navigation.replace('x8QGQZ');
        }, 'Weekly routine');
        if (id === 'x8QGQZ' && n === 'Choose start time') return {};
        if (id === 'x8QGQZ' && n === 'Open options' && last === 'Choose start time') return { hidden: true };
        if (id === 'x8QGQZ' && n === 'Selected value' && last === 'Choose start time') return { input: {
          value: routineStart, onChangeText: setRoutineStart, maxLength: 5, placeholder: 'HH:MM', accessibilityLabel: 'Routine start time',
        } };
        if (id === 'x8QGQZ' && n === 'Save routine') return press(() => {
          const days = ['Mon', 'Tue · selected', 'Wed', 'Thu · selected', 'Fri', 'Sat', 'Sun']
            .flatMap((day, i) => (checked[`routine-${day}`] ?? day.includes('selected')) ? [(i + 1) % 7] : []);
          if (!days.length) { setError('Choose at least one day.'); return; }
          if (minutes(routineStart) === null) { setError('Enter a valid start time in HH:MM.'); return; }
          const createdAt = Date.now();
          local.update(current => ({ routines: [...(current.routines ?? []), {
            id: `routine-${createdAt}`, activity: selectedKind, area: planArea, city: areaCity(planArea),
            days, time: routineStart, duration, createdAt,
          }] }));
          const next = Array.from({ length: 8 }, (_, i) => localDay(createdAt + i * dayMs))
            .findIndex(day => days.includes(new Date(`${day}T12:00:00+07:00`).getUTCDay()) && dayTime(day, routineStart) >= createdAt);
          setUpcomingOffset(Math.max(next, 0)); setSavedPlan(true);
          navigation.reset({ index: 0, routes: [{ name: 'JpEOA' }] });
        }, 'Save routine');
        if (upcomingScreens.has(id)) {
          if (n === 'Journal Date') return { content: monthLabel.format(Date.parse(upcomingDay)) };
          if (n === 'Activity saved confirmation') return { content: id === 'JpEOA' ? 'Routine scheduled' : 'Plan saved' };
          if (n.startsWith('Saved plans for')) return { children: currentPlans.length ? currentPlans.map(item =>
            item.routineId
              ? <NativeNode key={item.id} node={recordNode(routineRow, `plan-row:${item.id}`)} ancestors={[...ancestors, node]} />
            : id === 'zFkNe' && item.id === activePlanId
              ? <NativeNode key={item.id} node={screens.zFkNe.children!.flatMap(descendants).find(part => part.id === 'J5w0t')!} ancestors={[...ancestors, node]} />
              : <NativeNode key={item.id} node={recordNode(planRow, `plan-row:${item.id}`)} ancestors={[...ancestors, node]} />)
            : <Text style={textStyle}>No activities planned for this date.</Text> };
          const rowName = [node, ...ancestors].find(item => item.name?.startsWith('plan-row:'))?.name;
          const rowPlan = rowName ? currentPlans.find(item => item.id === rowName.slice(9)) : selectedPlan;
          if (rowPlan?.routineId) {
            if (n === rowName) return {};
            if (n === 'Activity') return { content: activityNames[rowPlan.activity] };
            if (n === 'Start time' || n === 'End time') return { content: localClock(n === 'Start time' ? rowPlan.start : rowPlan.end) };
            if (n === 'Repeat days') {
              const days = local.profile?.routines?.find(r => r.id === rowPlan.routineId)?.days ?? [];
              return { content: days.map(day => weekdays[day]).join(', ') };
            }
            if (n === 'Skip this session') return press(() => {
              local.update(current => ({ skippedOccurrences: [...(current.skippedOccurrences ?? []), rowPlan.id] }));
              setSavedPlan(false);
            }, 'Skip session');
            if (n === 'Log session') return press(() => startLog(rowPlan), 'Log session');
          }
          if (n.startsWith('plan-row:') && rowPlan) return press(() => { setActivePlanId(rowPlan.id); go('zFkNe'); }, `Open ${activityNames[rowPlan.activity]} plan at ${localClock(rowPlan.start)}`);
          if (rowPlan && n === 'Planned Running') return { content: activityNames[rowPlan.activity] };
          if (rowPlan && n === 'Running time window' && node.type === 'text') return { content: clockRange(rowPlan.start, rowPlan.end) };
          if (rowPlan && (n === 'Start time' || n === 'End time')) return { content: localClock(n === 'Start time' ? rowPlan.start : rowPlan.end) };
          if (rowPlan && n === 'Saved area value') return { content: rowPlan.area ?? rowPlan.city };
          if (rowPlan && n.startsWith('Open newly saved')) return press(() => go(ids.upcoming), 'Collapse plan');
          if (n.startsWith('Edit the selected plan')) return rowPlan && !rowPlan.routineId ? press(() => startPlan(rowPlan), 'Edit plan') : { hidden: true };
          if (n.startsWith('Log the selected plan') && rowPlan) return press(() => startLog(rowPlan), 'Log session');
        }
        if (planScreens.has(id)) {
          const schedule = ancestors.find(item => item.name === 'Alternative windows schedule');
          if (schedule) {
            const entry = schedule.children?.find(item => item === node || ancestors.includes(item));
            let option = entry && candidates[schedule.children!.indexOf(entry)];
            if (entry?.name === 'Best Window Card' && id === 'oV8Th' && Number.isFinite(plannedStart)) {
              option = { start: plannedStart, end: plannedStart + duration * 60000, score: plannedScore! };
            }
            if (entry === node) {
              if (!option) return { hidden: true };
              return { onPress: () => setSelectedWindow(localClock(option!.start)), selected: option.start === plannedStart,
                label: `Choose ${clockRange(option.start, option.end)}`, style: { borderColor: option.start === plannedStart ? '#DADAE0' : '#38383A' } };
            }
            if (option && node.type === 'text') {
              if (n === 'Start time' || n === 'End time') return { content: localClock(n === 'Start time' ? option.start : option.end) };
              if (n === 'Window Time' || /^\d{2}:\d{2}.*\d{2}:\d{2}$/.test(content)) return { content: clockRange(option.start, option.end) };
              if (/Score value|Forecast score value|Suitability rating/i.test(n)) return { content: option.score ? `${option.score.score}/100` : '—' };
              if (n === 'Forecast score category') return { content: option.score ? ['Good', 'Moderate', 'Caution', 'High caution'][option.score.level] : 'No score' };
              if (n === 'BT Reason' || n === 'Window Note') return { content: option.score ? 'Hourly area forecast' : 'Forecast unavailable for this time' };
              if (n === 'Recommended window label') return { content: id === 'oV8Th' ? editingPlan ? 'Saved time' : 'Custom time' : 'Recommended time' };
            }
            if (option && (n === 'Selected status badge' || n === 'Selected time check')) return { hidden: option.start !== plannedStart };
          }
          if (n === 'Compare Title' && candidates.length === 0) return { content: planForecast.loading ? 'Loading forecast…' : 'No scored times · choose a time manually' };
          if (n === 'Calculated session time') return { content: Number.isFinite(customStart) ? clockRange(customStart, customStart + duration * 60000) : 'Enter a valid time' };
          const checkingTime = ancestors.some(item => item.name === 'Full session forecast score');
          const showingScore = checkingTime || /Selected window score|Selected custom score|\/Factors\//.test(combined);
          const score = checkingTime ? customScore : plannedScore;
          if (showingScore && node.type === 'text') {
            const factor = /Air quality suitability/.test(trail) ? 'air' : /Heat index suitability/.test(trail) ? 'heat'
              : /UV index suitability/.test(trail) ? 'uv' : /Rain suitability/.test(trail) ? 'rain' : undefined;
            const reading = (id === 'LFKZH' ? customScore : score)?.readings.find(item => item.name === factor);
            if (factor && n === 'Score value') return { content: reading ? String([100, 70, 40, 10][reading.level]) : '—' };
            if (factor && n === 'Activity weight') return { content: reading ? `×${reading.weight} weight` : 'No data' };
            if (factor && n === 'Forecast score category') return { content: reading ? ['Good', 'Moderate', 'Caution', 'High caution'][reading.level] : 'No data' };
            if (n === 'Overall score value') return { content: (id === 'LFKZH' ? customScore : score)?.score != null
              ? `${(id === 'LFKZH' ? customScore : score)!.score}/100` : '—' };
            if (/Score value|Suitability rating|Forecast score value/i.test(n)) return { content: score ? `${score.score}/100` : '—' };
            if (/Forecast score category|Window status/i.test(n)) return { content: score ? ['Good', 'Moderate', 'Caution', 'High caution'][score.level] : 'No score' };
          }
          if (/^Check another time/.test(n)) return press(() => {
            const [hours, mins] = (Number.isFinite(plannedStart) ? localClock(plannedStart) : localClock(Date.now() + 3600000)).split(':');
            setCustomHour(hours); setCustomMinute(mins); go('xXRNA');
          }, 'Check another time');
          if (/^Use this time/.test(n)) return press(() => {
            if (!Number.isFinite(customStart) || customStart < Date.now()) { setError('Enter a valid future time.'); return; }
            setSelectedWindow(localClock(customStart)); navigation.replace('oV8Th');
          }, 'Use this time');
          if ((id === 'xXRNA' || id === 'T7Ejq') && n === 'Custom score · opens 14f') return press(() => go('LFKZH'), 'Score factors');
          if ((id === 'xXRNA' || id === 'T7Ejq') && n === 'Confirmation label') return { content: customScore ? 'Use this time' : 'Use time without a score' };
        }
        if (loggedScreens.has(id)) {
          if (n === 'Journal Date') return { content: monthLabel.format(Date.parse(loggedDay)) };
          if (n === 'Sessions Title') return { content: dateLabel(loggedDay) };
          if (n === 'Logged · Date filter') return press(() => openCalendar(ids.logged, loggedDay), 'Choose logged date');
          if (n === 'Sessions' && id !== 'g1lxA') {
            const header = node.children?.find(item => item.name === 'Logged · Date filter');
            return { children: <>
              {header && <NativeNode node={header} ancestors={[...ancestors, node]} />}
              {dailySessions.length ? dailySessions.map(item => <NativeNode key={item.id}
                node={recordNode(sessionRow, `session-row:${item.id}`)} ancestors={[...ancestors, node]} />) : <Text style={textStyle}>No sessions logged for this date.</Text>}
            </> };
          }
          if (n === 'Open Activity insights') return press(() => {
            setInsightsActivity(dailySessions[0]?.activity ?? prefs?.activity ?? 'Lari'); go(ids.insights);
          }, 'Activity insights');
        }
        if (id === 'g1lxA') {
          const first = new Date(calendarMonth);
          const month = first.getUTCMonth();
          if (n === 'Current month') return { content: monthLabel.format(first) };
          if (n === 'Previous month' || n === 'Next month') return press(() => {
            first.setUTCMonth(month + (n === 'Previous month' ? -1 : 1));
            setCalendarMonth(first.toISOString().slice(0, 10));
          }, n);
          if (n === 'Logged · Monthly calendar') {
            const offset = (first.getUTCDay() + 6) % 7;
            const count = new Date(Date.UTC(first.getUTCFullYear(), month + 1, 0)).getUTCDate();
            return { children: <>
              {node.children?.filter(child => !/^Week \d/.test(child.name ?? '')).map(child =>
                <NativeNode key={child.id} node={child} ancestors={[...ancestors, node]} />)}
              {Array.from({ length: Math.ceil((offset + count) / 7) }, (_, week) => <NativeNode key={week}
                node={{ ...calendarWeek, id: `calendar-week-${week}`, name: 'Calendar week', children: Array.from({ length: 7 }, (_, cell) => {
                  const number = week * 7 + cell - offset + 1;
                  const iso = `${calendarMonth.slice(0, 7)}-${String(number).padStart(2, '0')}`;
                  return number < 1 || number > count
                    ? { ...calendarCell, id: `blank-${cell}`, name: 'Empty day', children: [] }
                    : recordNode(calendarCell, `calendar-day:${iso}`);
                }) }} ancestors={[...ancestors, node]} />)}
            </> };
          }
          const iso = [node, ...ancestors].find(item => item.name?.startsWith('calendar-day:'))?.name?.slice(13);
          if (iso) {
            const filtering = calendarReturn === ids.logged;
            if (n.startsWith('calendar-day:')) return iso > today ? { style: { opacity: 0.4 }, label: dateLabel(iso) } : press(() => {
              if (filtering) setLoggedDay(iso); else setLogDate(iso);
              back();
            }, dateLabel(iso));
            if (node.type === 'text') return { content: String(Number(iso.slice(-2))) };
            if (n === 'Date label wrapper' && iso === (filtering ? loggedDay : logDate)) return { style: { borderWidth: 1, borderColor: '#F5F5F7' } };
          }
        }
        const sessionName = [node, ...ancestors].find(item => item.name?.startsWith('session-row:'))?.name;
        const rowSession = sessionName ? local.profile?.sessions.find(item => item.id === sessionName.slice(12)) : undefined;
        if (rowSession) {
          if (n === sessionName) return press(() => openSession(rowSession), `Open ${activityNames[rowSession.activity]} session at ${localClock(rowSession.start)}`);
          if (n === 'Session Act') return { content: activityNames[rowSession.activity] };
          if (n === 'Session Time') return { content: `${clockRange(rowSession.start, rowSession.end)} · ${rowSession.area ?? rowSession.city}` };
          if (n === 'Session Dur') return { content: `${(rowSession.end - rowSession.start) / 60000} min` };
        }
        if (sessionForm) {
          if (n === 'Field Date') return press(() => openCalendar(id, logDate), 'Session date');
          if (n === 'Original planned time' && loggingPlan) return { content: `Planned time: ${clockRange(loggingPlan.start, loggingPlan.end)}` };
          if (n === 'Area Value') return { content: sessionArea };
          if (n === 'Kebayoran Baru · map preview' && sessionArea !== defaultArea) return { hidden: true };
        }
        if (id === 'g1lxA' && n === 'Sessions') return { hidden: true };
        if (id === 'A5bjv2') {
          if (n === 'Nav Title') return { content: `${activityNames[insightsActivity]} sessions` };
          if (n === 'Card title') return { content: `${recentSessions.length} sessions` };
          if (n === 'Date range') return { content: `${dateLabel(localDay(Date.now() - 29 * dayMs))} – ${dateLabel(today)}` };
          if (n === 'Running session list') return { children: recentSessions.length
            ? recentSessions.map(item => <NativeNode key={item.id} node={recordNode(historyRow, `session-row:${item.id}`)} ancestors={[...ancestors, node]} />)
            : <Text style={textStyle}>No sessions for this activity yet.</Text> };
          if (/^Show \d+ more/.test(n)) return { hidden: true };
          if (rowSession && n === 'Session time') return { content: `${dateLabel(localDay(rowSession.start))} · ${localClock(rowSession.start)}` };
          if (rowSession && n === 'Session conditions') return { content: 'Conditions unavailable' };
          if (rowSession && n === 'Comfort check-in') return { content: ratingName(rowSession.checkIn?.rating) };
        }
        if ([ids.insights, 'E4qU7', 'u3FYw'].includes(id)) {
          const ratings = recentSessions.filter(item => item.checkIn);
          const total = recentSessions.reduce((sum, item) => sum + (item.end - item.start) / 60000, 0);
          const counts = Array.from({ length: 24 }, (_, h) => recentSessions.filter(item => Number(localClock(item.start).slice(0, 2)) === h).length);
          if (n === 'Date range') return { content: `${dateLabel(localDay(Date.now() - 29 * dayMs))} – ${dateLabel(today)}` };
          if (n === 'Filter by activity · Running') return press(() => choose('Activity', Object.values(activityNames), chosen => {
            const activity = (Object.keys(activityNames) as Activity[]).find(key => activityNames[key] === chosen);
            if (activity) setInsightsActivity(activity);
          }), 'Filter by activity');
          if (n === 'Selected activity') return { content: activityNames[insightsActivity] };
          if (n === 'Card title' && last === 'Activity habits') return { content: `${activityNames[insightsActivity]} summary` };
          if (n === 'Value' && last === 'Sessions') return { content: String(recentSessions.length) };
          if (n === 'Value' && last === 'Total duration') return { content: `${total} min` };
          if (last === '24 hourly start-time bars' && node.type === 'rectangle') {
            const index = ancestors.at(-1)?.children?.indexOf(node) ?? 0;
            return { style: { height: counts[index] ? Math.max(4, counts[index] / Math.max(...counts, 1) * 38) : 2 } };
          }
          if (n === 'Most common starting time') {
            const most = Math.max(...counts);
            return { content: most ? `${most} of ${recentSessions.length} sessions started at ${String(counts.indexOf(most)).padStart(2, '0')}:00 WIB.` : 'No sessions in the past 30 days.' };
          }
          if (n === 'Conditions during sessions') return { children: <Text style={textStyle}>Conditions are unavailable for these sessions.</Text> };
          if (n === 'Check-in coverage') return { content: ratings.length
            ? `${ratings.length} of ${recentSessions.length} sessions have a check-in` : 'No check-ins yet. Open a session to add one.' };
          if (n.startsWith('Comfort distribution') || n === 'Comfort ratings') return { hidden: !ratings.length };
          if (last.startsWith('Comfort distribution') || n === 'Rating count') {
            const count = ratings.filter(item => ratingName(item.checkIn?.rating) === (n === 'Rating count' ? last : n)).length;
            if (n === 'Rating count') return { content: String(count) };
            return count ? { style: { width: `${count / ratings.length * 100}%` } } : { hidden: true };
          }
          if (/^View \d+ runs/.test(n) && node.type === 'frame') return press(() => go('A5bjv2'), 'View sessions');
          if (n === 'Action label' && /^View \d+ runs/.test(content)) return { content: `View ${recentSessions.length} sessions` };
        }
        if (sessionScreens.has(id) && selectedSession && node.type === 'text') {
          if (n === 'Activity') return { content: activityNames[selectedSession.activity] };
          if (n === 'Session duration') return { content: `${(selectedSession.end - selectedSession.start) / 60000} min` };
          if (n === 'Actual session time') return { content: `${dateLabel(localDay(selectedSession.start))} · ${clockRange(selectedSession.start, selectedSession.end)}` };
          if (n === 'Session area') return { content: selectedSession.area ?? selectedSession.city };
          if (n === 'Saved comfort response' || n === 'Saved comfort rating') return { content: ratingName(selectedSession.checkIn?.rating) };
        }
        if (sessionScreens.has(id) && n === 'Conditions during this session' && id !== 'ZJv5Q') {
          return { children: <Text style={textStyle}>Conditions unavailable for this time and area.</Text> };
        }
        if (n.startsWith('Add check-in') && node.type === 'frame') return press(() => openCheckIn(), 'Add check-in');
        if (n === 'Edit check-in' && node.type === 'frame') return press(() => openCheckIn(true), 'Edit check-in');
        if (n === 'Skip check-in') return press(back, 'Skip check-in');
      }
      if (!demoMode && (id === ids.commute || editingCommute)) {
        if (editingUsualTime) {
          if (n === 'Commute Title') return { content: 'Usual time outside' };
          if (n === 'Step Label') return { content: 'ACTIVITY SETTINGS' };
          if (n === 'Button Continue') return press(saveCommute, 'Save usual time');
          if (node.id === 'zKzOX') return { content: 'Save usual time' };
          if (/Evening/i.test(n) && node.type === 'frame') return { hidden: true };
          if (n === 'Commute Sub' || n === 'Note Text' && !commuteError) return { content: 'Enter your usual outdoor time in WIB (24-hour format), or leave it empty.' };
        }
        const field = commuteFields[node.id as keyof typeof commuteFields];
        if (field) return { input: {
          value: commuteDraft[field[0]], placeholder: 'HH:MM', accessibilityLabel: field[1], maxLength: 5,
          autoCorrect: false, onChangeText: value => { setCommuteError(''); setCommuteDraft(draft => ({ ...draft, [field[0]]: value })); },
        }, style: { width: 60 } };
        if (n === 'Commute Sub') return { content: 'Enter a start and end time in WIB (24-hour format). Both windows are optional.' };
        if (n === 'Note Text' && commuteError) return { content: commuteError, style: { color: '#FF6482' } };
        if (n === 'Button Continue') return press(saveCommute, editingCommute ? 'Save commute windows' : 'Continue');
        if (n === 'Button Skip') return press(() => {
          setCommuteError('');
          if (editingCommute) back();
          else { setCommuteDraft(emptyCommute); go(ids.summary); }
        }, editingCommute ? 'Cancel' : 'Skip');
        if (editingCommute && n === 'Progress') return { hidden: true };
        if (editingCommute && n === 'Step Label') return { content: 'COMMUTE SETTINGS' };
        if (editingCommute && node.id === 'QEQ46') return { content: 'Cancel' };
        if (editingCommute && node.id === 'zKzOX') return { content: 'Save commute windows' };
      }
      if (!demoMode && id === ids.summary && n === 'Morning time range') return { content: commuteRange(commuteDraft.departStart, commuteDraft.departEnd) ?? 'Not set' };
      if (!demoMode && id === ids.summary && n === 'Evening time range') return { content: commuteRange(commuteDraft.returnStart, commuteDraft.returnEnd) ?? 'Not set' };
      if (!demoMode && id === 'A1zm7I') {
        if (n === 'Rain and commute information') return press(() => notice('Rain & commute', 'Hourly forecast in WIB. Commute suggestions compare complete forecast hours in your saved windows. Traffic and road safety are not included.'), 'About rain and commute');
        if (node.id === 'NEJLO') return press(() => editCommute(), 'Edit commute windows');
        if (n === 'CW Link') return { content: 'Edit commute windows' };
      }
      if (bindForecast && id === ids.home) {
        if (n === 'Avatar Initial') return { content: (local.profile?.name ?? name).trim().charAt(0).toUpperCase() };
        if (n === 'Planned Running') return { content: nextPlan ? activityNames[nextPlan.activity] : 'No planned activity' };
        if (n === 'Running time window') return { content: nextPlan ? clockRange(nextPlan.start, nextPlan.end) : '—' };
        if (n.startsWith('Open Running plan') && !nextPlan) return {};
      }
      if (node.sourceRef && n.startsWith('AV / Tab Bar')) return { style: { width: 350, maxWidth: '100%', alignSelf: 'center' } };
      if (tabScreens[n]) return press(() => { setFilter('All'); setTopic('All'); setQuery(''); navigation.reset({ index: 0, routes: [{ name: tabScreens[n] }] }); }, n === 'Tab Journal' ? 'Activities' : n.replace('Tab ', ''));
      if (n === 'Back' || n.startsWith('Close ') || n === 'Close' || n === 'Close Icon') return press(back, hasPenPanel(id) ? 'Close' : 'Back');
      if (n === 'Scrim' || n.includes('scrim') || n === 'Modal backdrop') return press(back, 'Dismiss');
      if (n === 'Tab Bar Wrapper') return { style: { justifyContent: 'center', alignItems: 'center' } };

      // Real native inputs keep the typography, padding and field containers from the design.
      if (node.type === 'text' && n === 'Value' && /Field (Full name|Email|Password|Confirm password)/i.test(trail)) {
        const field = [...ancestors].reverse().find(parent => parent.name?.startsWith('Field '))?.name ?? '';
        const isPassword = /password/i.test(field);
        if (id === 'vUiT9' && !demoMode && (isPassword || field === 'Field Email')) {
          return { content: isPassword ? '••••••••' : local.email ?? email };
        }
        const value = /Full name/.test(field) ? name : /Email/.test(field) ? email : /Confirm/.test(field) ? confirm : password;
        const change = /Full name/.test(field) ? setName : /Email/.test(field) ? setEmail : /Confirm/.test(field) ? setConfirm : setPassword;
        return { input: { value, onChangeText: change, editable: !signingIn, secureTextEntry: isPassword && !visiblePassword, autoCapitalize: /Full name/.test(field) ? 'words' : 'none', autoCorrect: false, keyboardType: /Email/.test(field) ? 'email-address' : 'default', accessibilityLabel: field.replace('Field ', '') } };
      }
      if (node.type === 'icon' && node.icon === 'eye') return press(() => setVisiblePassword(!visiblePassword), visiblePassword ? 'Hide password' : 'Show password');
      if (n === 'Inline Error') return { style: { opacity: error ? 1 : 0 } };
      if (n === 'Error Text' && error) return { content: error };
      if (n === 'Invalid time error' && error) return { content: error };
      if (n === 'Button Create account' || n === 'Button Log in') return signingIn ? { style: { opacity: 0.6 } } : press(() => void signIn());
      if (n === 'Login Alt') return press(() => { if (!signingIn) go(ids.register); });
      if (n === 'Register Alt' || n === 'Forgot Alt') return press(() => { if (!signingIn) go(ids.login); });
      if (n.startsWith('Forgot password')) return press(() => { if (!signingIn) go(ids.reset); });
      if (id === ids.reset && n === 'Forgot Body' && !demoMode) return { content: 'Password reset by email is not available in this release.' };
      if (n === 'Button Send reset link') return demoMode
        ? press(() => notice('Password recovery', 'Email recovery is not available for this local demo.'))
        : { style: { opacity: 0.45 } };

      if (n === 'Button Continue' || n === 'Button Skip' || n === 'Area sentuh Skip') return press(() => go(onboarding[Math.min(onboarding.indexOf(id) + 1, onboarding.length - 1)]));
      if (n === 'Button Explore my daily outlook') return press(finishSetup);
      if (n.startsWith('Chip ') && n !== 'Chip Row' || (id === ids.sensitivity && node.type === 'frame' && node.children?.some(child => child.name === 'Checkbox'))) {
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
      if (n === 'Location Row') return demoMode ? press(() => go(ids.location))
        : press(() => choose('Forecast area', Object.keys(referenceAreas), setArea), 'Choose forecast area');
      const indicatorRoutes: Record<string, string> = { 'Air quality summary': 'pyuCR', 'Heat index summary': 'txTun', 'UV index summary': 'ZEGgm', 'Rain summary': 'QSXzl' };
      if (indicatorRoutes[n]) return press(() => go(indicatorRoutes[n]));
      if (/^Plan activity (·|action)|^Add session$/.test(n)) return press(() => go(n === 'Add session' ? ids.log : n === 'Plan activity action' ? 'eps0R' : ids.plan));
      if (/^Open (Running|newly saved|Cycling) plan/.test(n)) return press(() => go('zFkNe'));
      if (n.startsWith('Edit the selected plan')) return press(() => go(ids.plan));
      if (n.startsWith('Log the selected plan')) return press(() => go('Lesqj'));
      if (/^Open rain|Rain detail|Rain and commute card/.test(n) || /Open rain detail/.test(content)) return press(() => go('A1zm7I'));
      if (n === 'Upcoming tab') return press(() => go(ids.upcoming));
      if (n === 'Logged tab') return press(() => go(ids.logged));
      if (n === 'Plan type' && node.type === 'frame') return press(() => go('eps0R'));
      if (/One-time plan|One time plan/i.test(n)) return press(() => go(ids.plan));
      if (/Weekly routine/i.test(n)) return press(() => go('x8QGQZ'));
      if (n === 'Save routine') return press(() => {
        if (!demoMode) return;
        const days = ['Mon', 'Tue · selected', 'Wed', 'Thu · selected', 'Fri', 'Sat', 'Sun'];
        const selected = days.flatMap((day, i) => (checked[`routine-${day}`] ?? day.includes('selected')) ? [(i + 1) % 7] : []);
        if (!selected.length) { setError('Choose at least one day.'); return; }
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
      if (n === 'Choose activity' || n === 'Choose activity · collapsed' || n.startsWith('Activity field ·') || n === 'Activity dropdown') return press(() => { setPickerReturn(id); go('CMm5S'); }, `Activity ${selectedActivity}`);
      if (/^Select (Running|Cycling|Walking|Commute)$/.test(n)) return press(() => {
        setSelectedActivity(n.replace('Select ', '')); if (navigation.canGoBack()) back(); else go(pickerReturn);
      });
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
      if (n === 'Calculated session time') return { content: Number.isFinite(customStart)
        ? clockRange(customStart, customStart + duration * 60000) : 'Enter a valid time' };
      if (/^Use this time/.test(n)) return press(() => { const clock = `${customHour.padStart(2, '0')}:${customMinute.padStart(2, '0')}`; if (!Number.isFinite(dayTime(fixtureDate, clock))) { setError('Use a valid 24-hour time.'); return; } setSelectedWindow(clock); navigation.replace('oV8Th'); });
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
      if (sessionForm && n === 'Field Chevron' && /Field (Started|Ended)/.test(trail)) return { hidden: true };
      if (node.type === 'text' && n === 'Field Value' && /Field (Started|Ended)/.test(trail)) {
        const end = /Ended/.test(trail);
        return { input: { value: end ? logEnd : logStart, onChangeText: value => { (end ? setLogEnd : setLogStart)(value); setError(''); },
          accessibilityLabel: end ? 'Actual end' : 'Actual start', textAlign: 'right', autoCorrect: false, maxLength: 5 },
        style: { width: 80, minHeight: 26 } };
      }
      if (node.type === 'text' && n === 'Field Value' && /Field Date/.test(trail) && logDate !== fixtureDate) return { content: new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(Date.parse(logDate)).replace('Sept', 'Sep') };
      if (n === 'Save' && sessionForm) return press(saveSession);
      if (n === 'Sheet Title' && [ids.checkin, 'N7AAx'].includes(id) && last === 'Session and check-in prompt') return selectedSession
        ? { content: `${activityNames[selectedSession.activity]} · ${clockRange(selectedSession.start, selectedSession.end)}` }
        : { hidden: true };
      if (n.startsWith('Add check-in')) return node.type === 'frame' ? press(() => go(ids.checkin)) : undefined;
      if (/^Feel (Comfortable|Neutral|Uncomfortable)/.test(n)) {
        const rating = n.match(/^Feel (Comfortable|Neutral|Uncomfortable)/)![1];
        return { onPress: () => setComfort(rating), selected: rating === comfort, style: { borderColor: rating === comfort ? '#F5F5F7' : '#38383A', backgroundColor: rating === comfort ? '#2C2C2E' : '#1C1C1E' } };
      }
      if (n === 'Done' && [ids.checkin, 'N7AAx'].includes(id)) return press(saveCheckin);
      if (n === 'Skip check-in') return press(() => go(ids.detail));
      if (n === 'Saved comfort response' || n === 'Saved comfort rating') return node.type === 'text' ? { content: comfort } : undefined;
      if (n === 'Edit check-in') return press(() => go('N7AAx'));
      if (n === 'Delete check-in') return id === 'G2saI' && last !== 'Delete check-in confirmation' ? {} : press(() => {
        if (id !== 'G2saI') go('G2saI');
        else { local.update(current => ({ sessions: current.sessions.map(session => session.id === savedSessionId ? { ...session, checkIn: undefined } : session) })); go('m7j7z'); }
      });
      if (n === 'Cancel' || n === 'Cancel Button') return press(back);
      if (n === 'Cancel plan selection') return press(back);
      if (n === 'Clear check-ins') return press(() => {
        local.update(current => ({ sessions: current.sessions.map(session => ({ ...session, checkIn: undefined })) }));
        back();
      });
      if (n === 'Save check-in' || n === 'Save changes' && id === 'N7AAx') return press(saveCheckin);

      if (n.startsWith('Filter ') && node.type === 'frame') {
        const category = n.slice(7);
        return { onPress: () => setFilter(category), selected: category === filter, style: { backgroundColor: category === filter ? '#F5F5F7' : '#2C2C2E' } };
      }
      if (n === 'Filter Label') return { style: { color: last.replace('Filter ', '') === filter ? '#000000' : '#FFFFFF' } };
      if ((healthcarePreview || id === ids.facilities) && n === 'Data Note' && !referenceFacilities.some(item => matchesFacility(item, filter, query))) {
        return { ...press(() => { setFilter('All'); setQuery(''); }, 'Clear facility filters'), content: 'No facilities found. Clear filters or try a different search.' };
      }
      if (healthcarePreview && n === 'Data Note') return { content: 'Healthcare reference · sample data.' };
      const facility = referenceFacilities.find(item => item.id === node.id);
      if (facility) return { hidden: !matchesFacility(facility, filter, query), ...press(() => {
        setReferenceFacility(facility); go('ccIJ9');
      }, facility.name) };
      if (id === 'ccIJ9') {
        if (n === 'Cover Title') return { content: referenceFacility.name };
        if (n === 'Badge Text') return { content: referenceFacility.type.toUpperCase() };
        if (n === 'Info Value' && last === 'Info Address') return { content: referenceFacility.address };
        if (!demoMode && ['Info Distance', 'Info Hours', 'Info Phone', 'Info Emergency', 'Call'].includes(n)) return { hidden: true };
        if (!demoMode && n === 'Caveat Text') return { content: 'Sample facility details. Verify information with the provider before visiting.' };
      }
      if (n === 'Directions Button') return demoMode
        ? press(() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(area)}`))
        : { hidden: true };
      if (n.startsWith('Cat ') && node.type === 'frame') {
        const category = n.slice(4); return { onPress: () => setTopic(category), selected: category === topic, style: { backgroundColor: category === topic ? '#F5F5F7' : '#2C2C2E' } };
      }
      if (n === 'Cat Label') return { style: { color: last.replace('Cat ', '') === topic ? '#000000' : '#FFFFFF' } };
      if (id === ids.discover && Object.hasOwn(articles, n)) {
        const key = n as keyof typeof articles;
        return { hidden: topic !== 'All' && articles[key].topic !== topic, ...press(() => { setArticleId(key); go('ElOZr'); }, articles[key].title) };
      }
      if (id === 'ElOZr' || id === 'oybqf') {
        if (n === 'Nav Title') return { content: article.topic };
        if (n === 'Art Title') return { content: article.title };
        if (n === 'Art Meta') return { content: `${article.topic} · ${article.minutes} min read` };
        if (n === 'Badge Text') return { content: article.topic.toUpperCase() };
        if (n === 'Cover Title' && article.topic !== 'Air') return { content: article.title };
        if (n === 'Paragraph') return { content: article.body[node.id === 'R7gdUq' ? 0 : 1] };
        if (n === 'Callout Title' && article.topic !== 'Air') return { content: 'Check your outlook' };
        if (n === 'Callout Body' && article.topic !== 'Air') return { content: 'Review the forecast for your area and the hours you plan to be outside.' };
        const sourceNames = ['Source BMKG · Prakiraan Cuaca Terbuka, 2026', 'Source CAMS regional ensemble via Open-Meteo', 'Source WHO Air Quality Guidelines, 2021'];
        const sourceIndex = [node, ...ancestors].map(item => sourceNames.indexOf(item.name ?? '')).find(index => index >= 0);
        if (sourceIndex !== undefined) {
          const source = article.sources[sourceIndex];
          if (!source) return { hidden: true };
          if (node.type === 'frame' && sourceNames[sourceIndex] === n) return press(() => openLink(source.url), source.title);
          if (n === 'Source Text') return { content: source.title };
        }
      }
      if (n === 'Score Link' || /Open activity score/.test(content)) return press(() => demoMode ? go(ids.plan) : startPlan());

      if (n === 'Profile Head' || n === 'Row Edit profile') return press(() => {
        setName(local.profile?.name ?? name);
        go('vUiT9');
      });
      if (n === 'Profile Name') return { content: local.profile?.name ?? name };
      if (n === 'Profile Email') return { content: local.email ?? email };
      if (n === 'Row Active location') return press(() => go(ids.location));
      if (['Row Environment priorities', 'Row Activities & usual time'].includes(n)) return press(() => go('lTfUB'));
      if (n === 'Row Activities') return press(() => go(ids.activities));
      if (n === 'Row Commute window' || n === 'Row Usual time outside') return !demoMode && n === 'Row Commute window'
        ? press(() => editCommute(), 'Commute window') : press(() => go(ids.commute));
      if (!demoMode && id === ids.profile && node.id === 'uDO8j') return { content: [
        commuteRange(prefs?.departStart, prefs?.departEnd), commuteRange(prefs?.returnStart, prefs?.returnEnd),
      ].filter(Boolean).join(' · ') || 'Not set' };
      if (n === 'Row Gear up preferences') return press(() => go('Lxxjx'));
      if (n === 'Row Notifications') return press(() => go('jc2Dv'));
      if (n === 'Row Home screen widget') return press(() => go('dCbA4'));
      if (n === 'Row Privacy & security' || n === 'Row Clear local data' || n === 'Row App settings') return press(() => go('B6V0UN'));
      if (n === 'Row Data sources') return press(() => choose('Data sources', ['Open-Meteo', 'BMKG', 'OpenStreetMap'], source => {
        openLink(source === 'BMKG' ? 'https://www.bmkg.go.id/cuaca' : source === 'OpenStreetMap'
          ? 'https://www.openstreetmap.org/copyright' : 'https://open-meteo.com/');
      }));
      if (n === 'Row About Aeriva') return press(() => notice('AERIVA', 'Know your environment. Plan your day.\nVersion 1.0.0'));
      if (/Log out|Logout/.test(n) && node.type === 'frame') return press(signOut);
      if (!demoMode) {
        if (id === 'vUiT9' && n === 'Note Text') return { content: 'Your display name is saved on this device. Online account changes are not available here.' };
        if (id === 'vUiT9' && n === 'Avatar Initial') return { content: name.trim().charAt(0).toUpperCase() };
        if (id === 'vUiT9' && n === 'Change Photo') return { style: { opacity: 0.45 } };
        if (id === 'vUiT9' && n === 'Nav Right') return press(() => {
          if (name.trim()) { local.update({ name: name.trim() }); back(); } else setError('Enter a display name.');
        }, 'Save display name');
        if (n === 'Row Export my data') return press(() => void exportProfile(), 'Export my data');
        if (n === 'Row Permissions') return Platform.OS === 'web'
          ? press(() => notice('Permissions', 'Change location access in your browser’s site settings.'))
          : press(() => void Linking.openSettings().catch(() => setError('Open permissions in Android settings.')));
        if (n === 'Row Sub' && /\/Row Permissions\//.test(combined)) return { content: 'Location is optional' };
        if (n === 'Row Sub' && /\/Row Session log\//.test(combined)) return { content: `${local.profile?.sessions.length ?? 0} saved sessions` };
        if (n === 'Row Sub' && /\/Row Comfort check-ins\//.test(combined)) return { content: `${local.profile?.sessions.filter(item => item.checkIn).length ?? 0} check-ins` };
        if (n === 'Row Sub' && /\/Row Delete account\//.test(combined)) return { content: 'Unavailable in this release' };
        if (n === 'Delete Note') return { content: 'Clearing local data does not delete your online account.' };
        if (id === 'jc2Dv' || id === 'z7kckn') {
          if (n === 'Perm Title') return { content: 'Notifications unavailable' };
          if (n === 'Perm Sub') return { content: 'This build does not schedule or send alerts.' };
          if (n === 'Toggle' || n === 'Group When') return { hidden: true };
          if (n === 'Notif Note') return { content: 'Open Home to check the latest forecast and BMKG warnings.' };
        }
        if (id === 'dCbA4') {
          if (n === 'Widget Intro') return { content: 'Design preview · the Android widget is not installed in this build.' };
          if (n === 'Toggle' || n === 'Group Add it to your home screen') return { hidden: true };
          if (n === 'Widget Note') return { content: 'The sample readings above are not a live forecast.' };
        }
        if (id === 'Lxxjx') {
          const hidden = local.profile?.hiddenGear ?? [];
          const checks = local.profile?.checkedGear?.day === today ? local.profile.checkedGear.ids : [];
          const itemName = [node, ...ancestors].find(item => item.name && Object.hasOwn(gearItems, item.name))?.name;
          const item = itemName ? gearItems[itemName] : undefined;
          if (item && n === itemName) return {
            hidden: hidden.includes(item), selected: checks.includes(item), label: nodeText(node).split('\n')[0],
            onPress: () => local.update(current => ({ checkedGear: { day: today,
              ids: toggleItem(current.checkedGear?.day === today ? current.checkedGear.ids : [], item) } })),
          };
          if (item && n === 'Item Reason') return { content: gearReasons[item] };
          if (item && n === 'Check') return { style: { backgroundColor: checks.includes(item) ? '#F5F5F7' : 'transparent' },
            children: checks.includes(item) ? <LucideCheck /> : null };
          if (n === 'Gear Intro') return { content: editingPlan ? activityNames[editingPlan.activity] : selectedActivity };
          if (n === 'Selected plan date and time') return { content: Number.isFinite(plannedStart)
            ? `${dateLabel(planDay)} · ${clockRange(plannedStart, plannedStart + duration * 60000)}` : 'General packing checklist' };
          if (n === 'Checklist progress') return { content: `${checks.filter(key => !hidden.includes(key)).length} of ${Object.values(gearItems).filter(key => !hidden.includes(key)).length} packed` };
          if (n === 'Manage checklist items' || n === 'Gear settings') return press(() => {
            const entries = Object.entries(gearItems).map(([key, value]) => ({
              id: value, label: `${hidden.includes(value) ? 'Show' : 'Hide'} ${key.slice(5).toLowerCase()}`,
            }));
            choose('Manage checklist', entries.map(entry => entry.label), label => {
              const gear = entries.find(entry => entry.label === label);
              if (gear) local.update(current => ({ hiddenGear: toggleItem(current.hiddenGear ?? [], gear.id) }));
            });
          }, 'Manage checklist items');
        }
        if (n === 'Toggle' && /\/Row Haptics\//.test(combined)) return {
          onPress: () => local.update(current => ({ haptics: !current.haptics })), label: 'Haptics',
          selected: Boolean(local.profile?.haptics),
          style: { backgroundColor: local.profile?.haptics ? '#F5F5F7' : '#38383A', justifyContent: local.profile?.haptics ? 'flex-end' : 'flex-start' },
        };
      }
      if (id === 'vUiT9' && /^Save/.test(n) && node.type === 'frame') return press(() => {
        if (name.trim()) { local.update({ name: name.trim() }); back(); } else setError('Enter a display name.');
      });
      if (n === 'Toggle') {
        const row = [...ancestors].reverse().find(parent => parent.name?.startsWith('Row '));
        const key = row?.name ?? combined;
        const initial = typeof node.fill === 'string' && node.fill.includes('accent');
        const selected = checked[key] ?? initial;
        return { onPress: () => toggle(key, initial), selected, label: key.replace('Row ', ''), style: { backgroundColor: selected ? '#F5F5F7' : '#38383A', justifyContent: selected ? 'flex-end' : 'flex-start' } };
      }
      if (['Row Session log', 'Row Comfort check-ins', 'Row Cached forecast'].includes(n) && ['B6V0UN', 'FM3d3', 'LcYdB'].includes(id)) return press(() => {
        if (n === 'Row Comfort check-ins') { go('LcYdB'); return; }
        const label = n.slice(4).toLowerCase();
        choose(`Clear ${label}?`, [`Clear ${label}`], () => {
          if (n === 'Row Session log') { local.update({ sessions: [] }); setClearedSessions(true); }
          else { forecast.clear(); planForecast.clear(); }
        });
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
    if (publicFacilities) extra = <CourtFacilities token={publicFacilities.token} signInAgain={signOut}
      selectFacility={facilityId => navigation.navigate('courtFacility', { facilityId })}
      openHealthcare={() => go('healthcareReference')} />;
    const showError = error && id !== ids.login;
    const errorText = showError ? <Text accessibilityLiveRegion="polite" role="alert" style={[textStyle, { color: '#FF8299' }]}>{error}</Text> : null;
    return <View style={{ flex: 1, paddingTop: Platform.OS === 'web' ? 0 : insets.top, backgroundColor: '#000000', ...(Platform.OS === 'web' ? { borderColor: '#38383A', borderWidth: 1, borderRadius: 24, overflow: 'hidden' } : {}) }}>
      {healthcarePreview && <CourtButton label="Kembali ke fasilitas publik" onPress={back} />}
      <PenScreen screenId={healthcarePreview ? ids.facilities : editingCommute ? ids.commute
        : editingLocation ? ids.location : editingActivities ? ids.activities : id} bind={bind} bottomInset={insets.bottom} extra={extra}
        onDismiss={back} notice={hasPenPanel(id) || sessionForm ? errorText : undefined} />
      {errorText && !hasPenPanel(id) && !sessionForm ? <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom: 104, padding: 12, borderRadius: 12, backgroundColor: '#2C2C2E' }}>{errorText}</View> : null}
    </View>;
  }
  const preview = demoMode && Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('screen') : null;
  if (fontError) return <SafeAreaProvider><View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', padding: 24 }}><Text style={{ color: '#FFF' }}>Font could not be loaded. Restart the app.</Text></View></SafeAreaProvider>;
  if (!loaded || !local.ready || !viewReady) return <SafeAreaProvider><StatusBar style="light" /><View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#F5F5F7" /></View></SafeAreaProvider>;
  const initial = preview && screens[preview] ? preview : Platform.OS !== 'web' ? 'UT7O6'
    : demoMode && local.email && local.profile?.preferences ? ids.home : ids.login;
  return <SafeAreaProvider><StatusBar style="light" />
    <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 390 : undefined, alignSelf: 'center', backgroundColor: '#000000' }}>
      <NavigationContainer theme={DarkTheme} ref={navigator} onStateChange={() => setFocusedRoute(navigator.getCurrentRoute()?.name ?? '')}>
        <Stack.Navigator initialRouteName={initial} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' }, animation: 'fade', animationDuration: 200 }}>
          {Object.keys(screens).map(id => <Stack.Screen key={id} name={id} options={{ title: screens[id].name }}>
            {({ navigation }) => <DesignRoute id={id} navigation={navigation} render={renderScreen} />}
          </Stack.Screen>)}
          <Stack.Screen name="courtFacility" options={{ title: 'Detail fasilitas publik' }}>
            {({ navigation, route }) => <DesignRoute id="courtFacility" navigation={navigation}
              render={(id, nav, insets) => renderScreen(id, nav, insets, route.params?.facilityId)} />}
          </Stack.Screen>
          <Stack.Screen name="healthcareReference" options={{ title: 'Referensi kesehatan' }}>
            {({ navigation }) => <DesignRoute id="healthcareReference" navigation={navigation} render={renderScreen} />}
          </Stack.Screen>
          <Stack.Screen name="commuteSettings" options={{ title: 'Commute settings' }}>
            {({ navigation }) => <DesignRoute id="commuteSettings" navigation={navigation} render={renderScreen} />}
          </Stack.Screen>
          <Stack.Screen name="usualTimeSettings" options={{ title: 'Usual time outside' }}>
            {({ navigation }) => <DesignRoute id="usualTimeSettings" navigation={navigation} render={renderScreen} />}
          </Stack.Screen>
          <Stack.Screen name="locationSettings" options={{ title: 'Location settings' }}>
            {({ navigation }) => <DesignRoute id="locationSettings" navigation={navigation} render={renderScreen} />}
          </Stack.Screen>
          <Stack.Screen name="activitySettings" options={{ title: 'Activity settings' }}>
            {({ navigation }) => <DesignRoute id="activitySettings" navigation={navigation} render={renderScreen} />}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
      <Modal visible={Boolean(choice)} transparent onRequestClose={dismissChoice} animationType="none">
        {choice && <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 390 : undefined, alignSelf: 'center' }}>
          <PanelLayer label={choice.title} centered={'message' in choice} onDismiss={dismissChoice}
            header={<Text accessibilityRole="header" style={{ ...textStyle, color: '#F5F5F7', fontSize: 20, fontFamily: 'SFProText600' }}>{choice.title}</Text>}
            footer={<CourtButton label={'message' in choice ? 'Close' : 'Cancel'} onPress={dismissChoice} />}>
            {'message' in choice ? <Text style={textStyle}>{choice.message}</Text>
              : choice.options.map(option => <CourtButton key={option} label={option} onPress={() => {
                dismissChoice(); choice.pick(option);
              }} />)}
          </PanelLayer>
        </View>}
      </Modal>
    </View>
  </SafeAreaProvider>;
}

function LucideCheck() {
  return <Text style={{ color: '#000000', fontSize: 12, lineHeight: 14, fontFamily: 'SFProText700' }}>✓</Text>;
}
