import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, Linking, Modal, Platform, ScrollView, Share, Switch, Text, TextInput, useWindowDimensions, Vibration, View } from 'react-native';
import { DarkTheme, NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { Inter_900Black } from '@expo-google-fonts/inter/900Black';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError, authenticate, deleteAccount, demoMode, forecastDay, isPoint, referenceAreas, requestPasswordReset, updateAccountName, validateSignIn } from '../ApiService';
import { defaults, dayTime, localClock, localDay, minutes, sessionError, toggle as toggleItem } from '../domain';
import type { PlannedActivity, Preferences, Sensitivity, Session } from '../domain';
import type { Activity, CourtSlot, Point, UserSession } from '../ApiService';
import { useLocalProfile } from '../local';
import { NativeNode, PenScreen, descendants, hasPenPanel, nodeText, screens } from './PenNative';
import type { BindNode, NodeBinding, PenNode } from './PenNative';
import { PanelLayer } from './PanelLayer';
import { getDevicePoint } from './deviceLocation';
import { forecastBinding, forecastScreens, useLiveForecast } from './liveForecast';
import { CourtButton, CourtFacilities, CourtFacilityDetail, PartnerLight } from './CourtFacilities';
import { LocalEventDetail, LocalEvents, VisitPreview } from './LocalEvents';
import { CommuteDropdown, commuteOptions, commuteOptionLabel } from './CommuteDropdown';
import { SessionHistory } from './SessionHistory';
import { alertNames, alertSchedule } from './alertSchedule';
import { deviceAlertPermission, supportsDeviceAlerts, syncDeviceAlerts } from './deviceAlerts';
import { publishForecastWidget } from './forecastWidget';
import { activityNames, clockRange, dateLabel, dayMs, plansForDay, planScore, suggestedTimes } from './activityFlow';
import { articles } from './referenceContent';
import { PivotApp } from '../pivot/PivotApp';
import { AccountButton, AccountField, AccountMessage, AccountScreen, AccountWelcome } from '../pivot/AccountUI';
import { ForecastAreaScreen, OnboardingScreen } from '../pivot/OnboardingScreen';
import { SignupScreen } from '../pivot/SignupScreen';
import { ResetPasswordScreen } from '../pivot/ResetPasswordScreen';
import { colors, Label, Page } from '../pivot/PivotUI';
import { bindDeviceOwner, forgetDeviceOwner, loadDeviceOwner } from '../pivot/deviceOwner';
import type { RecordingIdentity } from '../pivot/recordingIdentity';
import { keepRecorderOnSignOut } from '../pivot/useRecorder';

type RouteParams = { facilityId?: string; eventId?: number; slot?: CourtSlot; independent?: boolean };
type Routes = Record<string, RouteParams | undefined>;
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
type Place = { area: string; coordinates?: Point; searchedPlace?: boolean };
const defaultPlace: Place = { area: defaultArea };
const currentLocation = 'Current location';
const formatPoint = ({ lat, lon }: Point) => `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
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
const sampleHospitalAddress = descendants(screens.ccIJ9).find(node => node.id === 'PnDeL')!.content!;
const referenceFacilities = (screens[ids.facilities].children?.find(node => node.name === 'Body')?.children ?? [])
  .filter(node => node.name?.startsWith('Facility ')).map(node => {
    const field = (name: string) => descendants(node).find(child => child.name === name)?.content ?? '';
    return { id: node.id, name: field('Fac Name'), type: field('Fac Type'),
      address: node.id === 'AC41k' ? sampleHospitalAddress : field('Facility address') };
  });
const matchesFacility = (facility: typeof referenceFacilities[number], filter: string, query: string) =>
  (filter === 'All' || facility.type.toLowerCase().includes(filter === 'Puskesmas' ? 'community health' : filter.toLowerCase()))
  && `${facility.name} ${facility.type} ${facility.address}`.toLowerCase().includes(query.trim().toLowerCase());
const ratingName = (rating?: string) => rating === 'Nyaman' ? 'Comfortable' : rating === 'Kurang nyaman' ? 'Uncomfortable' : rating ? 'Neutral' : 'No check-in';
const recordNode = (template: PenNode, name: string): PenNode => ({ ...template, name, id: name });
const fonts = {
  Inter_400Regular, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold, Inter_900Black,
  SFProText400: require('../../assets/pen/SFPro-Text-400.ttf'), SFProText500: require('../../assets/pen/SFPro-Text-500.ttf'),
  SFProText600: require('../../assets/pen/SFPro-Text-600.ttf'), SFProText700: require('../../assets/pen/SFPro-Text-700.ttf'),
  SFProDisplay400: require('../../assets/pen/SFPro-Display-400.ttf'), SFProDisplay500: require('../../assets/pen/SFPro-Display-500.ttf'),
  SFProDisplay600: require('../../assets/pen/SFPro-Display-600.ttf'), SFProDisplay700: require('../../assets/pen/SFPro-Display-700.ttf'),
};
const legacyUI = demoMode || (__DEV__ && process.env.EXPO_PUBLIC_LEGACY_UI === '1');
const signedInHome = legacyUI ? ids.home : 'pivot';
const signedOutHome = legacyUI ? ids.login : 'pivotWelcome';
const pivotRoutes = ['pivot', 'pivotWelcome', 'pivotSetup', 'pivotArea', 'pivotAccount', 'pivotNotifications', 'pivotReset'];
const lightRoutes = new Set([...pivotRoutes, ids.login, ids.register, ids.reset]);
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
const commuteFields = [
  ['hxdeb', 'FKUMZ', 'departStart', 'Morning start'], ['pwPN4', 'CSmt3', 'departEnd', 'Morning end'],
  ['vd07y', 'ksZct', 'returnStart', 'Evening start'], ['GyISL', 'HqFTP', 'returnEnd', 'Evening end'],
] as const;
const cancelWidth = { width: 'auto' as const, minWidth: 48, paddingHorizontal: 10 };
const commuteRange = (start?: string, end?: string) => start && end ? `${start}–${end} WIB` : null;

export default function DesignApp() {
  const preview = demoMode && Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('screen') : null;
  const [loaded, fontError] = useFonts(fonts);
  const { height: viewportHeight } = useWindowDimensions();
  const local = useLocalProfile();
  const navigator = useNavigationContainerRef<Routes>();
  const [session, setSession] = useState<UserSession | null>(null);
  const [deviceOwner, setDeviceOwner] = useState<RecordingIdentity | null>(null);
  const [deviceOwnerReady, setDeviceOwnerReady] = useState(legacyUI || Platform.OS === 'web');
  const leavingAccount = useRef(false);
  const [signingIn, setSigningIn] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [deletion, setDeletion] = useState<{ password: string; error: string }>();
  const [email, setEmail] = useState(demoMode ? 'rani@aeriva.app' : '');
  const [name, setName] = useState(demoMode ? 'Rani Prameswari' : '');
  const [password, setPassword] = useState(demoMode ? 'Aeriva24' : '');
  const [confirm, setConfirm] = useState(demoMode ? 'Aeriva24' : '');
  const [visiblePassword, setVisiblePassword] = useState(false);
  const [error, setError] = useState('');
  const [accountNotice, setAccountNotice] = useState('');
  const [resetRequested, setResetRequested] = useState(false);
  const [homePlace, setHomePlace] = useState<Place>(defaultPlace);
  const area = homePlace.area;
  const setArea = (name: string) => setHomePlace({ area: name });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [topic, setTopic] = useState('All');
  const [articleId, setArticleId] = useState<keyof typeof articles>('Article What PM2.5 actually measures');
  const [referenceFacility, setReferenceFacility] = useState(referenceFacilities[0]);
  const [selectedDay, setSelectedDay] = useState(24);
  const [forecastOffset, setForecastOffset] = useState(0);
  const forecast = useLiveForecast(session?.token, area, forecastDay(forecastOffset), homePlace.coordinates);
  const [focusedRoute, setFocusedRoute] = useState('');
  const [planOffset, setPlanOffset] = useState(0);
  const [upcomingOffset, setUpcomingOffset] = useState(0);
  const [planPlace, setPlanPlace] = useState<Place>(defaultPlace);
  const planArea = planPlace.area;
  const [sessionArea, setSessionArea] = useState(area);
  const [pendingPlace, setPendingPlace] = useState<Place>(defaultPlace);
  const [areaQuery, setAreaQuery] = useState(preview === 'hXlRH' ? 'Kebayoran' : '');
  const [locating, setLocating] = useState(false);
  const locationRequest = useRef<symbol | undefined>(undefined);
  const cancelLocation = () => {
    if (!locationRequest.current) return;
    locationRequest.current = undefined;
    setLocating(false);
  };
  const [editingPlan, setEditingPlan] = useState<PlannedActivity>();
  const [activePlanId, setActivePlanId] = useState<string>();
  const [loggingPlan, setLoggingPlan] = useState<PlannedActivity>();
  const [calendarMonth, setCalendarMonth] = useState(() => `${(demoMode ? fixtureDate : localDay()).slice(0, 7)}-01`);
  const [loggedDay, setLoggedDay] = useState(() => demoMode ? fixtureDate : localDay());
  const [insightsActivity, setInsightsActivity] = useState<Activity>('Lari');
  const planForecast = useLiveForecast(planScreens.has(focusedRoute) ? session?.token : undefined,
    planArea, forecastDay(planOffset), planPlace.coordinates);
  const [selectedActivity, setSelectedActivity] = useState('Running');
  const [duration, setDuration] = useState(30);
  const [routineStart, setRoutineStart] = useState('07:00');
  const [selectedWindow, setSelectedWindow] = useState('');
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
  const [commuteDraft, setCommuteDraft] = useState(demoMode
    ? { departStart: '06:30', departEnd: '08:00', returnStart: '16:30', returnEnd: '18:00' } : emptyCommute);
  const [commuteError, setCommuteError] = useState('');
  const [choice, setChoice] = useState<{ title: string; options: string[]; pick: (value: string) => void } | { title: string; message: string }>();
  const [alertsAllowed, setAlertsAllowed] = useState(false);
  const nativeFeatures = supportsDeviceAlerts && !demoMode;
  const nowProfile = session ? local.profile : undefined;
  const currentForecast = forecastOffset === 0 && !forecast.error ? forecast.data : undefined;
  const snapshotScope = JSON.stringify([session?.email, area, homePlace.coordinates]);
  const lastHome = useRef<{ scope: string; data?: typeof currentForecast } | undefined>(undefined);
  const dismissChoice = () => setChoice(undefined);

  useEffect(() => {
    if (!nativeFeatures) return;
    const check = () => { void deviceAlertPermission().then(setAlertsAllowed).catch(() => setAlertsAllowed(false)); };
    check();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => subscription.remove();
  }, [nativeFeatures]);
  useEffect(() => {
    if (!nativeFeatures || !local.ready) return;
    if (!nowProfile && local.email) return; // Keep saved widgets and reminders while waiting for login after a restart.
    if (currentForecast || lastHome.current?.scope !== snapshotScope) lastHome.current = { scope: snapshotScope, data: currentForecast };
    const savedForecast = lastHome.current?.data;
    const now = Date.now();
    const plans = nowProfile ? Array.from({ length: 7 }, (_, i) => plansForDay(nowProfile, localDay(now + i * dayMs))).flat() : [];
    void syncDeviceAlerts(nowProfile && alertsAllowed ? alertSchedule(nowProfile, savedForecast, plans, now) : [])
      .catch(() => setError('Device reminders could not be updated.'));
    if (!nowProfile || !savedForecast?.periods.length) {
      void publishForecastWidget(null).catch(() => undefined);
    } else {
      const period = savedForecast.periods.find(item => Date.parse(item.start) >= now - 3600000);
      const activity = nowProfile.widgetActivity ?? nowProfile.preferences?.activity ?? 'Aktivitas luar ruang';
      const next = suggestedTimes(savedForecast, localDay(now), 30, activity, nowProfile.preferences?.sensitivity ?? [], now)[0];
      void publishForecastWidget({
        updatedAt: savedForecast.generatedAt, area: nowProfile.widgetCity ? area.split(', ')[0] : undefined,
        air: period?.values.air ?? null, rain: period?.values.rainChance ?? null,
        next: next ? `Next ${localClock(next.start)}` : undefined, activity: activityNames[activity],
      }).catch(() => undefined);
    }
  }, [alertsAllowed, area, currentForecast, local.email, local.ready, nativeFeatures, nowProfile, snapshotScope]);

  useEffect(() => {
    if (legacyUI || Platform.OS === 'web') return;
    let active = true;
    void loadDeviceOwner().then(owner => { if (active) setDeviceOwner(owner); }).catch(() => undefined)
      .finally(() => { if (active) setDeviceOwnerReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!legacyUI || Platform.OS === 'web') return;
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
        if (demoMode && typeof value.area === 'string' && Object.hasOwn(referenceAreas, value.area)) setArea(value.area);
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
      if (navigator.isReady()) {
        if (legacyUI || !deviceOwner) navigator.resetRoot({ index: 0, routes: [{ name: ids.login }] });
        else if (navigator.getRootState()?.routes.at(-1)?.name !== 'pivot') {
          navigator.resetRoot({ index: 0, routes: [{ name: signedInHome }] });
        }
      }
    }, Math.max(0, session.expiresAt - Date.now()));
    return () => clearTimeout(expiry);
  }, [session, navigator, deviceOwner]);

  const toggle = (key: string, initial = false) => setChecked(current => ({ ...current, [key]: !(current[key] ?? initial) }));
  function renderScreen(id: string, navigation: Navigation, insets: Insets, params?: RouteParams) {
    const go = (target: string) => { setError(''); navigation.navigate(target); };
    const offlineOwner = !legacyUI && deviceOwner?.email === local.email ? deviceOwner : null;
    const signedIn = demoMode ? Boolean(local.email) : Boolean(session || offlineOwner);
    const back = () => {
      if (signingIn) return;
      setError('');
      navigation.canGoBack() ? navigation.goBack() : go(signedIn ? signedInHome : signedOutHome);
    };
    const signOut = () => {
      if (leavingAccount.current) return;
      leavingAccount.current = true;
      void (async () => {
        try {
          if (!legacyUI && deviceOwner) {
            await keepRecorderOnSignOut(deviceOwner.owner);
            await forgetDeviceOwner();
          }
          local.signOut();
          setDeviceOwner(null);
          setSession(null);
          setPassword('');
          setError('');
          setAccountNotice('');
          navigation.reset({ index: 0, routes: [{ name: signedOutHome }] });
        } catch {
          setError('Could not finish signing out. Stop recording and try again.');
        } finally { leavingAccount.current = false; }
      })();
    };
    const { facilityId, eventId, slot, independent } = params ?? {};
    const partnerPage = session && { token: session.token, signInAgain: legacyUI ? signOut : () => go(ids.login), back, top: insets.top, bottom: insets.bottom };
    if (id === 'localEvents') return partnerPage && <LocalEvents {...partnerPage} independent={independent}
      select={eventId => navigation.navigate('localEvent', { eventId, independent })} />;
    if (id === 'localEvent') return partnerPage && eventId ? <LocalEventDetail key={eventId} {...partnerPage} id={eventId} independent={independent}
      planVisit={independent ? undefined : () => navigation.navigate('visitFacility', { eventId })}
      target={independent ? {
        saved: Boolean(local.profile?.calendarEvents?.some(event => event.id === eventId)), error: local.error,
        toggle: event => local.update(profile => {
          const entries = profile.calendarEvents ?? [];
          if (entries.some(entry => entry.id === event.id)) return { calendarEvents: entries.filter(entry => entry.id !== event.id) };
          if (!event.time || Date.parse(event.time.end) <= Date.now()) return {};
          return { calendarEvents: [...entries,
            { id: event.id, title: event.title, start: Date.parse(event.time.start), end: Date.parse(event.time.end) }] };
        }),
      } : undefined}
      chooseArea={pick => setChoice({ title: 'Pilih distrik outlook', options: Object.keys(referenceAreas), pick })} /> : null;
    if (id === 'visitFacility') return partnerPage && eventId ? <ScrollView contentContainerStyle={{ padding: 20, gap: 16,
      paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}>
      <CourtButton label="Kembali ke detail acara" onPress={back} />
      <CourtFacilities {...partnerPage} selectFacility={facilityId => navigation.navigate('courtFacility', { facilityId, eventId })} />
    </ScrollView> : null;
    if (id === 'pivotFacilities') return partnerPage && <Page title="Public facilities" subtitle="CourtSlot · Public catalog"
      back={back} backLabel="Kembali ke Explore">
      <CourtFacilities {...partnerPage} independent
        selectFacility={facilityId => navigation.navigate('courtFacility', { facilityId, independent: true })} />
    </Page>;
    if (id === 'visitPreview') return partnerPage && eventId && facilityId && slot
      ? <VisitPreview {...partnerPage} {...{ eventId, facilityId, slot }} /> : null;
    if (id === 'courtFacility') return partnerPage && facilityId ? <CourtFacilityDetail
      key={facilityId} id={facilityId} {...partnerPage} independent={independent}
      selectVisitSlot={eventId ? slot => navigation.navigate('visitPreview', { facilityId, eventId, slot }) : undefined} /> : null;
    const healthcarePreview = id === 'healthcareReference';
    const editingUsualTime = id === 'usualTimeSettings';
    const editingCommute = id === 'commuteSettings' || editingUsualTime;
    const editingLocation = id === 'locationSettings';
    const editingActivities = id === 'activitySettings';
    const sessionForm = [ids.log, 'Lesqj', 'pWky7'].includes(id);
    const mapPicker = ['eLIx7', 'AjkkL', 'hXlRH'].includes(id);
    const locationForm = [ids.location, 'b0dXO'].includes(id) || editingLocation;
    const compactCalendar = id === 'g1lxA' && viewportHeight - insets.top - insets.bottom < 460;
    const dateRowHeight = compactCalendar ? 36 : 44;
    const demoWindow = selectedWindow || (id === 'oV8Th' ? '14:15' : id === 'T0XY8' ? '11:00' : '10:30');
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
    const alternatives = id === 'oV8Th' ? candidates.filter(option => option.start !== plannedStart) : candidates;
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
      local.update({ preferences: { ...defaults, ...commuteDraft, city: areaCity(area), ...homePlace,
        activity: demoMode ? activityLabels[selectedActivity] ?? 'Lari' : onboardingActivities[chosenActivities[0]] ?? 'Aktivitas luar ruang',
        sensitivity: demoMode ? ['air', 'heat'] : chosenSensitivity, activities: chosenActivities } });
      navigation.reset({ index: 0, routes: [{ name: signedInHome }] });
    };
    const openLocation = () => {
      if (!legacyUI) { go('pivotArea'); return; }
      setAreaQuery(''); setPendingPlace(homePlace); go('locationSettings');
    };
    const openAreaPicker = () => {
      setAreaReturn(id); setPendingPlace(sessionForm ? { area: sessionArea } : planPlace); setAreaQuery('');
      go(sessionForm ? 'AjkkL' : 'eLIx7');
    };
    const locate = async (accept: (place: Place) => void, duringOnboarding = false) => {
      if (locationRequest.current) return;
      const request = Symbol();
      locationRequest.current = request;
      setLocating(true);
      setError('');
      try {
        const coordinates = await getDevicePoint();
        if (locationRequest.current !== request || !navigation.isFocused()) return;
        if (!coordinates) {
          if (duringOnboarding) go('b0dXO');
          else setError('Location access is off. Search for an area instead.');
          return;
        }
        if (!isPoint(coordinates)) throw new Error('Invalid position');
        accept({ area: currentLocation, coordinates, searchedPlace: undefined });
        setAreaQuery('');
      } catch {
        if (locationRequest.current === request && navigation.isFocused()) {
          setError('Location could not be read. Choose an area manually.');
        }
      } finally {
        if (locationRequest.current === request) cancelLocation();
      }
    };
    if (!legacyUI && id === 'pivotWelcome') return <AccountWelcome
      signIn={() => go(ids.login)} signUp={() => { setAccountNotice(''); go(ids.register); }} />;
    if (!legacyUI && id === ids.register) {
      const returnToLogin = () => navigation.reset({ index: 1, routes: [{ name: signedOutHome }, { name: ids.login }] });
      return <SignupScreen back={back} signIn={returnToLogin} completed={address => {
        setEmail(address); setPassword(''); setConfirm(''); setError('');
        setAccountNotice('Account created. Log in with the password you just created.');
        returnToLogin();
      }} />;
    }
    if (id === 'pivotSetup') return session && <OnboardingScreen key={session.email} name={session.name}
      initialArea={area} cancel={signOut} finish={({ area, priorities, favorites, reminders }) => {
        setArea(area);
        const favorite = favorites[0];
        const activity = favorite === 'Cycling' || favorite === 'Indoor cycling' ? 'Bersepeda'
          : favorite?.includes('running') ? 'Lari'
          : favorite === 'Brisk walking' || favorite === 'Hiking' ? 'Jalan kaki' : 'Aktivitas luar ruang';
        local.update({ preferences: { ...defaults, area, city: areaCity(area), activity, activities: favorites,
          sensitivity: priorities.filter(key => key !== 'rain'), forecastPriorities: priorities, activityReminders: reminders } });
        navigation.reset({ index: 0, routes: [{ name: signedInHome }] });
      }} />;
    if (id === 'pivotArea') return <ForecastAreaScreen current={area} back={back} select={area => {
      setArea(area);
      local.update(current => ({ preferences: { ...(current.preferences ?? defaults), area, city: areaCity(area), coordinates: undefined, searchedPlace: undefined } }));
      back();
    }} />;
    if (id === 'pivot') return (session || offlineOwner) && <PivotApp key={offlineOwner?.owner ?? session!.email}
      name={session?.name ?? offlineOwner!.name} identity={offlineOwner} remote={Boolean(session)}
       area={area} coordinates={homePlace.coordinates} privatePosition={Boolean(homePlace.coordinates && !homePlace.searchedPlace)} token={session?.token}
       profile={local.profile} forecast={forecast} nextPlan={nextPlan}
      savePlan={(plan, replacing) => local.update(current => ({ plans: replacing
        ? (current.plans ?? []).map(item => item.id === replacing ? plan : item)
        : [...(current.plans ?? []), plan] }))}
      removePlan={key => local.update(current => ({ plans: (current.plans ?? []).filter(item => item.id !== key) }))}
      planError={local.error}
      openCalendarEvent={eventId => session ? navigation.navigate('localEvent', { eventId, independent: true }) : go(ids.login)}
      removeCalendarEvent={eventId => local.update(current => ({
        calendarEvents: (current.calendarEvents ?? []).filter(event => event.id !== eventId),
      }))}
       signOut={signOut} signInAgain={() => go(ids.login)} notice={error} chooseArea={place => {
         cancelLocation();
         const selected = { ...place, searchedPlace: true };
         setHomePlace(selected);
         local.update(current => ({ preferences: { ...(current.preferences ?? defaults), ...selected, city: areaCity(place.area) } }));
       }}
      locate={() => void locate(place => {
        setHomePlace(place);
        local.update(current => ({ preferences: { ...(current.preferences ?? defaults), ...place } }));
      })}
      openExternal={screen => {
        if ((screen === 'events' || screen === 'facilities' || screen === 'profile') && !session && offlineOwner) go(ids.login);
        else if (screen === 'events') navigation.navigate('localEvents', { independent: true });
        else if (screen === 'facilities') navigation.navigate('pivotFacilities');
        else if (screen === 'profile') { setName(session?.name ?? ''); go('pivotAccount'); }
        else go({ plans: ids.upcoming, notifications: 'pivotNotifications', manual: ids.log, history: ids.logged }[screen]);
      }} />;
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
          setCommuteError('Choose an end time after the start, or set both times to “Not set”.');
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
      setAccountNotice('');
      try {
        const user = await authenticate(account, password, registering ? name.trim() : undefined);
        if (!legacyUI && Platform.OS !== 'web') {
          if (deviceOwner) await keepRecorderOnSignOut(deviceOwner.owner);
          setDeviceOwner(await bindDeviceOwner(user));
        }
        local.signIn(user.email, user.name);
        const saved = local.preferencesFor(user.email);
        const coordinates = isPoint(saved?.coordinates) ? saved.coordinates : undefined;
         setHomePlace(coordinates ? { area: saved?.area || currentLocation, coordinates, searchedPlace: saved?.searchedPlace === true }
          : saved?.area && Object.hasOwn(referenceAreas, saved.area) ? { area: saved.area } : defaultPlace);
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
        navigation.reset({ index: 0, routes: [{ name: local.hasPreferences(user.email) ? signedInHome : legacyUI ? ids.intro : 'pivotSetup' }] });
      } catch (failure) {
        setError(failure instanceof ApiError ? failure.message : 'Could not log in. Try again.');
      } finally {
        setSigningIn(false);
      }
    };
    const sendResetLink = async () => {
      const address = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setError('Enter a valid email address.'); return; }
      if (accountBusy) return;
      setAccountBusy(true);
      setError('');
      try {
        await requestPasswordReset(address);
        if (legacyUI) notice('Check your email', 'If this email has an account, we’ll send a password reset link.');
        else setResetRequested(true);
      } catch (failure) {
        setError(failure instanceof ApiError && [404, 503].includes(failure.status)
          ? 'Password recovery is unavailable right now.'
          : failure instanceof ApiError ? failure.message : 'Could not request a reset link.');
      } finally {
        setAccountBusy(false);
      }
    };
    if (!legacyUI && id === ids.login) return <AccountScreen title="Log in to AERIVA" back={signingIn ? undefined : () => {
      setPassword('');
      back();
    }} close>
      <AccountField label="Email address" placeholder="Email" value={email} onChangeText={setEmail} editable={!signingIn}
        autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" />
      <AccountField label="Password" placeholder="Password" value={password} onChangeText={setPassword} editable={!signingIn}
        autoCapitalize="none" autoComplete="current-password" maxLength={128} password onSubmitEditing={() => void signIn()} />
      {!!error && <AccountMessage error>{error}</AccountMessage>}
      {!!accountNotice && !error && <AccountMessage>{accountNotice}</AccountMessage>}
      <AccountButton label={signingIn ? 'Logging in…' : 'Log in'} onPress={() => void signIn()} disabled={signingIn} />
      <AccountButton label="Forgot password" variant="link" disabled={signingIn} onPress={() => {
        setPassword(''); setResetRequested(false); go(ids.reset);
      }} />
      <AccountButton label="Create an account" variant="outline" disabled={signingIn} onPress={() => {
        setPassword(''); setAccountNotice(''); go(ids.register);
      }} />
    </AccountScreen>;
    if (!legacyUI && id === 'pivotReset') return <ResetPasswordScreen close={back}
      login={() => { setResetRequested(false); navigation.popTo(ids.login); }}
      requestLink={() => { setResetRequested(false); back(); }} />;
    if (!legacyUI && id === ids.reset) return resetRequested
      ? <AccountScreen title="Check your email" subtitle="If there’s a matching account and recovery is available, you’ll receive a reset link."
        back={() => setResetRequested(false)}>
        <AccountButton label="Open reset link" onPress={() => go('pivotReset')} />
        <AccountButton label="Back to log in" variant="link" onPress={back} />
      </AccountScreen>
      : <AccountScreen title="Forgot your password?" subtitle="Enter your email address to request a password reset link." back={accountBusy ? undefined : back}>
        <AccountField label="Email address" placeholder="Email" value={email} onChangeText={setEmail} editable={!accountBusy}
          autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" />
        {!!error && <AccountMessage error>{error}</AccountMessage>}
        <AccountButton label={accountBusy ? 'Sending…' : 'Send reset link'} disabled={accountBusy} onPress={() => void sendResetLink()} />
        <AccountButton label="I already have a reset link" variant="link" disabled={accountBusy} onPress={() => go('pivotReset')} />
      </AccountScreen>;
    const saveAccountName = async () => {
      if (accountBusy) return;
      const value = name.trim();
      if (!value || value.length > 100) { setError('Enter a name with 1–100 characters.'); return; }
      if (demoMode) { local.update({ name: value }); back(); return; }
      if (!session) return;
      setAccountBusy(true);
      setError('');
      try {
        const saved = await updateAccountName(session.token, value);
        local.update({ name: saved });
        setSession(current => current?.token === session.token ? { ...current, name: saved } : current);
        if (navigation.isFocused()) back();
      } catch (failure) {
        setError(failure instanceof ApiError ? failure.message : 'Could not save your name.');
      } finally {
        setAccountBusy(false);
      }
    };
    const savePlan = () => {
      if (!demoMode) {
        if (!Number.isFinite(plannedStart) || plannedStart < Date.now()) {
          setError('Choose a future time before saving.'); return;
        }
        const updated: PlannedActivity = {
          id: editingPlan?.id ?? `plan-${Date.now()}`, activity: selectedKind,
          start: plannedStart, end: plannedStart + duration * 60000, city: areaCity(planArea), ...planPlace,
        };
        local.update(current => ({ plans: [...(current.plans ?? []).filter(plan => plan.id !== updated.id), updated] }));
        setSavedPlan(true); setUpcomingOffset(planOffset); setEditingPlan(undefined);
        navigation.reset({ index: 0, routes: [{ name: ids.upcoming }] });
        return;
      }
      const date = `2026-09-${String(selectedDay).padStart(2, '0')}`;
      const start = dayTime(date, demoWindow);
      if (!Number.isFinite(start)) { setError('Choose a valid time.'); return; }
      local.update(current => ({ plans: [...(current.plans ?? []), { id: String(Date.now()), activity: activityLabels[selectedActivity] ?? 'Lari',
        start, end: start + duration * 60000, city: areaCity(planArea), ...planPlace }] }));
      setSelectedWindow(demoWindow);
      setSavedPlan(true); go(ids.upcoming);
    };
    const saveSession = () => {
      const start = dayTime(logDate, logStart), end = dayTime(logDate, logEnd);
      const invalid = sessionError(start, end, local.profile?.sessions ?? []);
      if (invalid) { setError(invalid); return; }
      const sessionId = String(Date.now());
      const recordedArea = sessionArea;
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
      setEditingPlan(plan);
      setPlanPlace(plan?.area ? { area: plan.area, coordinates: isPoint(plan.coordinates) ? plan.coordinates : undefined } : homePlace);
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
      Keyboard.dismiss();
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
    if (id === 'pivotAccount') return session && <AccountScreen title="Privacy & data"
      subtitle="Activities stay private unless you choose to share a card." back={accountBusy ? undefined : back}>
      <AccountField label="Display name" value={name} onChangeText={setName} editable={!accountBusy} maxLength={100} autoComplete="name" />
      <AccountMessage>{session.email}</AccountMessage>
      {!!error && <AccountMessage error>{error}</AccountMessage>}
      <AccountButton label="Save display name" disabled={accountBusy} onPress={() => void saveAccountName()} />
      <AccountButton label="Export preferences and previous log" variant="outline" onPress={() => void exportProfile()} />
      <AccountMessage>Export individual recordings and GPS from the Activity screen.</AccountMessage>
      {Platform.OS !== 'web' && <AccountButton label="Device permissions" variant="outline"
        onPress={() => void Linking.openSettings().catch(() => setError('Open permissions in device settings.'))} />}
      <AccountButton label="Delete online account" variant="link" onPress={() => setDeletion({ password: '', error: '' })} />
    </AccountScreen>;
    if (id === 'pivotNotifications') return <AccountScreen title="Notifications & reminders"
      subtitle="Reminders use your saved plans and the last forecast available on this device." back={back}>
      {!nativeFeatures ? <AccountMessage>Device notifications are unavailable in this build.</AccountMessage> : <>
        {!alertsAllowed && <AccountButton label="Enable notifications" onPress={() => void deviceAlertPermission(true)
          .then(setAlertsAllowed).catch(() => setError('Notification permission could not be checked.'))} />}
        {alertNames.map(label => <View key={label} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Label>{label}</Label><Switch accessibilityLabel={label} value={Boolean(local.profile?.notifications.includes(label))}
            onValueChange={() => local.update(current => ({ notifications: toggleItem(current.notifications, label) }))} />
        </View>)}
        <AccountButton label={`Daily brief time · ${local.profile?.briefAt ?? '07:00'} WIB`} variant="outline"
          onPress={() => choose('Daily brief time · WIB', commuteOptions(local.profile?.briefAt ?? '07:00').filter(Boolean),
            time => local.update({ briefAt: time }))} />
        {(['quietStart', 'quietEnd'] as const).map((key, index) => <AccountButton key={key}
          label={`${index ? 'Quiet hours end' : 'Quiet hours start'} · ${local.profile?.[key] ?? (index ? '06:00' : '22:00')} WIB`}
          variant="outline" onPress={() => choose('Quiet hours · WIB', commuteOptions(local.profile?.[key] ?? '').filter(Boolean),
            time => local.update({ [key]: time }))} />)}
      </>}
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text>}
    </AccountScreen>;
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
      if (id === 'g1lxA') {
        const first = new Date(calendarMonth);
        const month = first.getUTCMonth();
        if (n === 'Current month') return { content: monthLabel.format(first) };
        if (n === 'Previous month' || n === 'Next month') {
          const disabled = n === 'Next month' && calendarMonth.slice(0, 7) >= today.slice(0, 7);
          return { ...press(() => {
            first.setUTCMonth(month + (n === 'Previous month' ? -1 : 1));
            setCalendarMonth(first.toISOString().slice(0, 10));
          }, n), disabled, style: disabled ? { opacity: 0.4 } : undefined };
        }
        if (n === 'Logged · Monthly calendar') {
          const offset = (first.getUTCDay() + 6) % 7;
          const count = new Date(Date.UTC(first.getUTCFullYear(), month + 1, 0)).getUTCDate();
          return { children: <>
            {node.children?.filter(child => !/^Week \d/.test(child.name ?? '')).map(child =>
              <NativeNode key={child.id} node={child} ancestors={[...ancestors, node]} />)}
            {Array.from({ length: Math.ceil((offset + count) / 7) }, (_, week) => <NativeNode key={week}
              node={{ ...calendarWeek, height: dateRowHeight, id: `calendar-week-${week}`, name: 'Calendar week',
                children: Array.from({ length: 7 }, (_, cell) => {
                  const number = week * 7 + cell - offset + 1;
                  const iso = `${calendarMonth.slice(0, 7)}-${String(number).padStart(2, '0')}`;
                  const base = { ...calendarCell, height: dateRowHeight };
                  return number < 1 || number > count
                    ? { ...base, id: `blank-${cell}`, name: 'Empty day', children: [] }
                    : recordNode(base, `calendar-day:${iso}`);
                }) }} ancestors={[...ancestors, node]} />)}
          </> };
        }
        const iso = [node, ...ancestors].find(item => item.name?.startsWith('calendar-day:'))?.name?.slice(13);
        if (iso) {
          const filtering = loggedScreens.has(calendarReturn);
          const selected = iso === (filtering ? loggedDay : logDate);
          if (n.startsWith('calendar-day:')) return { ...press(() => {
            if (filtering) setLoggedDay(iso); else setLogDate(iso);
            back();
          }, dateLabel(iso)), selected, disabled: iso > today, style: iso > today ? { opacity: 0.4 } : undefined };
          if (n === 'Day number') return { content: String(Number(iso.slice(-2))),
            style: selected ? { color: '#000000', fontFamily: 'SFProText700' } : undefined };
          if (n === 'Date label wrapper') return { style: { maxWidth: '100%', ...(selected && { backgroundColor: '#F5F5F7' }) } };
        }
        if (n === 'Sessions' && !demoMode) return { hidden: true };
      }
      if (loggedScreens.has(id)) {
        if (n === 'Journal Date') return { content: monthLabel.format(Date.parse(loggedDay)) };
        if (n === 'Sessions Title') return { content: dateLabel(loggedDay) };
        if (n === 'Logged · Date filter') return press(() => openCalendar(id, loggedDay), 'Choose logged date');
        if (demoMode && n === 'Sessions' && loggedDay !== fixtureDate) {
          return { children: <>
            {node.children?.filter(item => item.name === 'Logged · Date filter').map(item =>
              <NativeNode key={item.id} node={item} ancestors={[...ancestors, node]} />)}
            <Text style={textStyle}>No sessions logged for this date.</Text>
          </> };
        }
      }
      if (sessionForm && n === 'Field Date') return press(() => openCalendar(id, logDate), 'Session date');
      if (mapPicker || (!demoMode && signedIn && locationForm)) {
        const pending = mapPicker || editingLocation;
        const matches = Object.keys(referenceAreas).filter(item => item.toLowerCase().includes(areaQuery.trim().toLowerCase()));
        const place = pending ? pendingPlace : homePlace;
        const value = place.area;
        const acceptPlace = pending ? setPendingPlace : setHomePlace;
        const selectArea = (chosen: string) => { cancelLocation(); acceptPlace({ area: chosen }); setAreaQuery(''); setError(''); };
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
          else notice('Location permissions', 'Allow location in the browser settings for this page, or search for an area below.');
        }, 'Open device settings') : press(() => void locate(acceptPlace, !editingLocation), 'Use my current location');
        if (n === 'GPS Sub' && id !== 'b0dXO') return { content: locating ? 'Finding your location…'
          : place.coordinates ? formatPoint(place.coordinates) : value };
        if (locationForm && n === 'Location Sub' && id !== 'b0dXO') {
          return { content: 'GPS is optional. Your selected location is saved on this device and used to get forecasts.' };
        }
        if (locationForm && n === 'Button Continue') return press(() => {
          cancelLocation();
          setAreaQuery('');
          if (editingLocation) {
            setHomePlace(pendingPlace);
            local.update(current => ({ preferences: { ...(current.preferences ?? defaults), area: pendingPlace.area,
               city: areaCity(pendingPlace.area), coordinates: pendingPlace.coordinates, searchedPlace: pendingPlace.searchedPlace } }));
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
          cancelLocation();
          if ([ids.log, 'Lesqj', 'pWky7'].includes(areaReturn)) setSessionArea(pendingPlace.area);
          else {
            setPlanPlace(pendingPlace);
            if (!demoMode) setSelectedWindow('');
          }
          setAreaQuery(''); back();
        }, 'Use this area');
        if (mapPicker && n === 'Map instructions') return { content: locating ? 'Finding your location…'
          : 'Drag to explore the reference map. Use search or GPS to choose an area.' };
        if (mapPicker && n === 'Center on selected area') return press(() => void locate(setPendingPlace), 'Use my current location');
        if (mapPicker && value !== defaultArea && ['Approximate selected district', 'Selected area center', 'Current district highlight', 'Current district center'].includes(n)) return { hidden: true };
        if (mapPicker && node.type === 'text' && last === 'Selected district and city' && (n === 'District' || n === 'City')) {
          return { content: n === 'City' ? (place.coordinates ? formatPoint(place.coordinates) : value.split(', ').at(-1)) : value.split(', ')[0] };
        }
      }
      if ((n.startsWith('Planned area ·') || n === 'Change area button') && node.type === 'frame') return press(openAreaPicker, 'Change area');
      if (n === 'Planned area value') return { content: planArea };
      if (sessionForm && n === 'Area Value') return { content: sessionArea };
      if (!demoMode && signedIn) {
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
          if (editingActivities && n === 'Button Skip') return { ...press(back, 'Cancel'), style: cancelWidth };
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
          setPlanPlace(homePlace); setSelectedActivity(activityNames[prefs?.activity ?? 'Aktivitas luar ruang']); setDuration(30);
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
            id: `routine-${createdAt}`, activity: selectedKind, city: areaCity(planArea), ...planPlace,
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
            const custom = id === 'oV8Th' && entry?.name === 'Best Window Card';
            const slot = entry && schedule.children!.filter(item => id !== 'oV8Th' || item.name !== 'Best Window Card').indexOf(entry);
            const option = custom && Number.isFinite(plannedStart)
              ? { start: plannedStart, end: plannedStart + duration * 60000, score: plannedScore }
              : slot === undefined ? undefined : alternatives[slot];
            if (entry === node) {
              if (!option) return { hidden: true };
              return { onPress: () => {
                setSelectedWindow(localClock(option.start));
                if (id === 'oV8Th' && !custom) navigation.replace(ids.plan);
              }, selected: option.start === plannedStart,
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
          const score = checkingTime || id === 'LFKZH' ? customScore : plannedScore;
          if (showingScore && node.type === 'text') {
            const factor = /Air quality suitability/.test(trail) ? 'air' : /Heat index suitability/.test(trail) ? 'heat'
              : /UV index suitability/.test(trail) ? 'uv' : /Rain suitability/.test(trail) ? 'rain' : undefined;
            const reading = score?.readings.find(item => item.name === factor);
            if (factor && n === 'Score value') return { content: reading ? String([100, 70, 40, 10][reading.level]) : '—' };
            if (factor && n === 'Activity weight') return { content: reading ? `×${reading.weight} weight` : 'No data' };
            if (factor && n === 'Forecast score category') return { content: reading ? ['Good', 'Moderate', 'Caution', 'High caution'][reading.level] : 'No data' };
            if (n === 'Overall score value') return { content: score ? `${score.score}/100` : '—' };
            if (/Score value|Suitability rating|Forecast score value/i.test(n)) return { content: score ? `${score.score}/100` : '—' };
            if (/Forecast score category|Window status/i.test(n)) return { content: score ? ['Good', 'Moderate', 'Caution', 'High caution'][score.level] : 'No score' };
          }
          if (/^Check another time/.test(n)) return press(() => {
            const [hours, mins] = (Number.isFinite(plannedStart) ? localClock(plannedStart) : localClock(Date.now() + 3600000)).split(':');
            setCustomHour(hours); setCustomMinute(mins); go('xXRNA');
          }, 'Check another time');
          if (/^Use this time/.test(n)) return press(() => {
            if (!Number.isFinite(customStart) || customStart < Date.now()) { setError('Enter a valid future time.'); return; }
            setError('');
            setSelectedWindow(localClock(customStart)); navigation.popTo('oV8Th');
          }, 'Use this time');
          if ((id === 'xXRNA' || id === 'T7Ejq') && n === 'Custom score · opens 14f') return press(() => go('LFKZH'), 'Score factors');
          if ((id === 'xXRNA' || id === 'T7Ejq') && n === 'Confirmation label') return { content: customScore ? 'Use this time' : 'Use time without a score' };
        }
        if (loggedScreens.has(id)) {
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
        const sessionName = [node, ...ancestors].find(item => item.name?.startsWith('session-row:'))?.name;
        const rowSession = sessionName ? local.profile?.sessions.find(item => item.id === sessionName.slice(12)) : undefined;
        if (rowSession) {
          if (n === sessionName) return press(() => openSession(rowSession), `Open ${activityNames[rowSession.activity]} session at ${localClock(rowSession.start)}`);
          if (n === 'Session Act') return { content: activityNames[rowSession.activity] };
          if (n === 'Session Time') return { content: `${clockRange(rowSession.start, rowSession.end)} · ${rowSession.area ?? rowSession.city}` };
          if (n === 'Session Dur') return { content: `${(rowSession.end - rowSession.start) / 60000} min` };
        }
        if (sessionForm) {
          if (n === 'Original planned time' && loggingPlan) return { content: `Planned time: ${clockRange(loggingPlan.start, loggingPlan.end)}` };
          if (n === 'Kebayoran Baru · map preview' && sessionArea !== defaultArea) return { hidden: true };
        }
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
        if (sessionScreens.has(id) && n === 'Conditions during this session') {
          const heading = node.children?.find(child => child.name === 'Session conditions heading');
          return { children: <>
            {heading && <NativeNode node={heading} ancestors={[...ancestors, node]} />}
            {selectedSession && session ? <SessionHistory key={selectedSession.id} token={session.token} session={selectedSession} />
              : <Text style={textStyle}>Conditions unavailable for this time and area.</Text>}
          </> };
        }
        if (n.startsWith('Add check-in') && node.type === 'frame') return press(() => openCheckIn(), 'Add check-in');
        if (n === 'Edit check-in' && node.type === 'frame') return press(() => openCheckIn(true), 'Edit check-in');
        if (n === 'Skip check-in') return press(back, 'Skip check-in');
      }
      if (id === ids.commute || editingCommute) {
        if (editingUsualTime) {
          if (n === 'Commute Title') return { content: 'Usual time outside' };
          if (n === 'Step Label') return { content: 'ACTIVITY SETTINGS' };
          if (n === 'Button Continue') return press(saveCommute, 'Save usual time');
          if (node.id === 'zKzOX') return { content: 'Save usual time' };
          if (/Evening/i.test(n) && node.type === 'frame') return { hidden: true };
          if (n === 'Commute Sub' || n === 'Note Text' && !commuteError) return { content: 'Choose your usual outdoor time in WIB, or leave both times unset.' };
        }
        const field = commuteFields.find(([controlId, valueId]) => node.id === controlId || node.id === valueId);
        if (field) {
          const [, valueId, key, name] = field;
          const time = commuteDraft[key];
          const label = editingUsualTime ? name.replace('Morning ', '') + ' time' : name;
          if (node.id === valueId) return { content: commuteOptionLabel(time), style: time ? undefined : { fontSize: 15 } };
          const change = (value: string) => { setCommuteError(''); setCommuteDraft(draft => ({ ...draft, [key]: value })); };
          if (Platform.OS === 'ios') return press(() => choose(label, commuteOptions(time).map(commuteOptionLabel),
            value => change(value === 'Not set' ? '' : value)), `${label}, ${commuteOptionLabel(time)}`);
          return { overlay: <CommuteDropdown label={label} time={time} onChange={change} /> };
        }
        if (n === 'Commute Sub') return { content: 'Choose a start and end time in WIB. Both windows are optional.' };
        if (n === 'Note Text' && commuteError) return { content: commuteError, style: { color: '#FF6482' } };
        if (n === 'Button Continue') return press(saveCommute, editingCommute ? 'Save commute windows' : 'Continue');
        if (n === 'Button Skip') return { ...press(() => {
          setCommuteError('');
          if (editingCommute) back();
          else { setCommuteDraft(emptyCommute); go(ids.summary); }
        }, editingCommute ? 'Cancel' : 'Skip'), style: editingCommute ? cancelWidth : undefined };
        if (editingCommute && n === 'Progress') return { hidden: true };
        if (editingCommute && n === 'Step Label') return { content: 'COMMUTE SETTINGS' };
        if (editingCommute && node.id === 'QEQ46') return { content: 'Cancel' };
        if (editingCommute && node.id === 'zKzOX') return { content: 'Save commute windows' };
      }
      if (id === ids.summary && n === 'Morning time range') return { content: commuteRange(commuteDraft.departStart, commuteDraft.departEnd) ?? 'Not set' };
      if (id === ids.summary && n === 'Evening time range') return { content: commuteRange(commuteDraft.returnStart, commuteDraft.returnEnd) ?? 'Not set' };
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
      if (tabScreens[n]) return press(() => { setFilter('All'); setTopic('All'); setQuery(''); navigation.reset({
        index: 0, routes: [{ name: n === 'Tab Home' ? signedInHome : tabScreens[n] }],
      }); }, n === 'Tab Journal' ? 'Activities' : n.replace('Tab ', ''));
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
      if (n === 'Button Send reset link') return demoMode
        ? press(() => notice('Password recovery', 'Email recovery is not available for this local demo.'))
        : press(() => void sendResetLink(), 'Send reset link');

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
      if (n === 'GPS Option') return press(() => choose('Location', ['Kebayoran Baru, Jakarta Selatan', 'Bandung, Coblong', 'Jakarta Pusat, Gambir'], setArea));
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
      if (/^Plan activity (·|action)|^Add session$/.test(n)) return press(() => {
        if (n === 'Add session') { setSessionArea(area); go(ids.log); }
        else if (n === 'Plan activity action') go('eps0R');
        else { setPlanPlace(homePlace); setSelectedWindow(''); go(ids.plan); }
      });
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
      if (/Planned area field|Change area/.test(n) && node.type === 'frame') return press(openAreaPicker, 'Change area');
      if (demoMode && id === 'oV8Th') {
        if (node.id === 'UV0av' || node.id === 'xI0Ix') {
          const time = node.id === 'UV0av' ? '10:30' : '16:30';
          if (demoWindow === time) return { hidden: true };
          return press(() => { setSelectedWindow(time); go(ids.plan); });
        }
        if (n === 'Selected custom score · opens 14f') return { hidden: true };
        if (n === 'Best Window Card') return {};
        if (n === 'Start time' && content === '14:15') return { content: demoWindow };
        if (n === 'End time' && content === '14:45') return { content: localClock(dayTime(fixtureDate, demoWindow) + duration * 60000) };
        if (n === 'BT Reason') return { content: 'Custom time · Unscored' };
        if (n === 'Forecast score value') return { content: '—' };
      }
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
      if (/^Use this time/.test(n)) return press(() => {
        const clock = `${customHour.padStart(2, '0')}:${customMinute.padStart(2, '0')}`;
        if (!Number.isFinite(dayTime(fixtureDate, clock))) { setError('Use a valid 24-hour time.'); return; }
        setError('');
        setSelectedWindow(clock); navigation.popTo('oV8Th');
      });
      if (savedPlan && n === 'Running time window' && /Running · saved plan/.test(trail)) {
        const end = dayTime(fixtureDate, selectedWindow) + duration * 60000;
        return { content: `${selectedWindow} → ${new Date(end + 7 * 3600000).toISOString().slice(11, 16)}` };
      }
      if (/^Open (Running|Commute) session/.test(n)) return clearedSessions ? { hidden: true } : press(() => go(ids.detail));
      if (/^Open Activity insights$|Row Comfort pattern|Activity insights (link|card)/i.test(n)) return press(() => go(ids.insights));
      if (n === 'View sessions' || n === 'View 12 runs' || /Browse.*sessions|Running sessions|Open.*sessions/i.test(n) && node.type === 'frame') return press(() => go('A5bjv2'));
      if (id === 'A5bjv2' && node.type === 'frame' && /^\w{3}, \d+ Sep ·/.test(n)) return press(() => go('LucZa'));
      if (sessionForm && n === 'Field Chevron' && /Field (Started|Ended)/.test(trail)) return { hidden: true };
      if (node.type === 'text' && n === 'Field Value' && /Field (Started|Ended)/.test(trail)) {
        const end = /Ended/.test(trail);
        return { input: { value: end ? logEnd : logStart, onChangeText: value => { (end ? setLogEnd : setLogStart)(value); setError(''); },
          accessibilityLabel: end ? 'Actual end' : 'Actual start', textAlign: 'right', autoCorrect: false, maxLength: 5 },
        style: { width: 80, minHeight: 26 } };
      }
      if (node.type === 'text' && n === 'Field Value' && /Field Date/.test(trail)) return { content: dateLabel(logDate) };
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
        if (n === 'Info Address') return { style: { alignItems: 'flex-start', gap: 12 } };
        if (n === 'Info Value' && last === 'Info Address') return { content: referenceFacility.address, style: { flex: 1, minWidth: 0 } };
        if (n === 'Call' || (!demoMode || referenceFacility.id !== 'AC41k') &&
          ['Info Distance', 'Info Hours', 'Info Phone', 'Info Emergency'].includes(n)) return { hidden: true };
        if (n === 'Caveat Text') return { content: 'Sample facility details. Verify information with the provider before visiting.' };
      }
      if (n === 'Directions Button') return demoMode
        ? press(() => openLink(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${referenceFacility.name}, ${referenceFacility.address}`)}`))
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
        if (n === 'Callout') return { style: { height: 'auto', minHeight: 108 } };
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
      if (id === 'dCbA4' && n === 'Widget Previews') return { style: { flexWrap: 'wrap' } };
      if (id === 'dCbA4' && n === 'Widget Medium') return { style: { maxWidth: '100%' } };
      if (n === 'Row Privacy & security' || n === 'Row Clear local data' || n === 'Row App settings') return press(() => go('B6V0UN'));
      if (n === 'Row Data sources') return press(() => choose('Data sources', ['Open-Meteo', 'BMKG', 'OpenStreetMap'], source => {
        openLink(source === 'BMKG' ? 'https://www.bmkg.go.id/cuaca' : source === 'OpenStreetMap'
          ? 'https://www.openstreetmap.org/copyright' : 'https://open-meteo.com/');
      }));
      if (n === 'Row About Aeriva') return press(() => notice('AERIVA', 'Know your environment. Plan your day.\nVersion 1.0.0'));
      if (/Log out|Logout/.test(n) && node.type === 'frame') return press(signOut);
      if (!demoMode) {
        if (id === 'vUiT9' && n === 'Note Text') return { content: 'Your name is saved to your account. Email and password cannot be edited here.' };
        if (id === 'vUiT9' && n === 'Avatar Initial') return { content: name.trim().charAt(0).toUpperCase() };
        if (id === 'vUiT9' && n === 'Change Photo') return { style: { opacity: 0.45 } };
        if (id === 'vUiT9' && n === 'Nav Right') return press(() => void saveAccountName(), 'Save display name');
        if (n === 'Row Export my data') return press(() => void exportProfile(), 'Export my data');
        if (n === 'Row Permissions') return Platform.OS === 'web'
          ? press(() => notice('Permissions', 'Change location access in your browser’s site settings.'))
          : press(() => void Linking.openSettings().catch(() => setError('Open permissions in Android settings.')));
        if (n === 'Row Sub' && /\/Row Permissions\//.test(combined)) return { content: 'Location is optional' };
        if (n === 'Row Sub' && /\/Row Session log\//.test(combined)) return { content: `${local.profile?.sessions.length ?? 0} saved sessions` };
        if (n === 'Row Sub' && /\/Row Comfort check-ins\//.test(combined)) {
          const count = local.profile?.sessions.filter(item => item.checkIn).length ?? 0;
          return { content: `${count} check-in${count === 1 ? '' : 's'}` };
        }
        if (n === 'Row Delete account' && session) return press(() => setDeletion({ password: '', error: '' }), 'Delete account');
        if (n === 'Row Sub' && /\/Row Delete account\//.test(combined)) return { content: 'Requires your current password' };
        if (n === 'Row Sub' && /\/Row (Notifications|Home screen widget)\//.test(combined)) return {
          content: !nativeFeatures ? 'Unavailable in this build' : /\/Row Notifications\//.test(combined)
            ? alertsAllowed ? 'Manage saved reminders' : 'Permission needed' : 'Saved forecast on Android Home',
        };
        if (n === 'Delete Note') return { content: 'Account deletion does not clear this device. Export any local data you want to keep using first.' };
        if (id === 'jc2Dv' || id === 'z7kckn') {
          if (!nativeFeatures) {
            if (n === 'Perm Title') return { content: 'Notifications unavailable' };
            if (n === 'Perm Sub') return { content: 'Use the AERIVA Android build to schedule reminders.' };
            if (n === 'Toggle' || n === 'Group When') return { hidden: true };
            if (n === 'Notif Note') return { content: 'Open Home to check the latest forecast and BMKG warnings.' };
          } else {
            const allowAlerts = async () => {
              try {
                const allowed = await deviceAlertPermission(true);
                setAlertsAllowed(allowed);
                if (!allowed) choose('Allow AERIVA notifications', ['Open Android settings'],
                  () => void Linking.openSettings().catch(() => setError('Open AERIVA settings from Android.')));
              } catch { setError('Could not check notification permission.'); }
            };
            if (n === 'Perm Text' && !alertsAllowed) return press(() => void allowAlerts(), 'Enable notifications');
            if (n === 'Perm Title') return { content: alertsAllowed ? 'Notifications are on' : 'Enable notifications' };
            if (n === 'Perm Sub') return { content: alertsAllowed ? 'Choose which updates you receive' : 'Allow Android to send reminders' };
            const key = alertNames.find(item => combined.includes(`/Row ${item}/`));
            const options = (current: string) => commuteOptions(current).filter(Boolean);
            if (n === 'Toggle' && key) {
              const selected = Boolean(local.profile?.notifications.includes(key));
              return { ...press(() => local.update(current => ({ notifications: toggleItem(current.notifications, key) })), key),
                selected, style: { backgroundColor: selected ? '#F5F5F7' : '#38383A', justifyContent: selected ? 'flex-end' : 'flex-start' } };
            }
            if (n === 'Row Daily brief') return {};
            if (n === 'Row Sub' && last === 'Row Daily brief') return { ...press(() => choose('Daily brief time · WIB', options(local.profile?.briefAt ?? '07:00'),
              time => local.update({ briefAt: time })), 'Change daily brief time'), content: `${local.profile?.briefAt ?? '07:00'} WIB · tap to change` };
            if (n === 'Row Quiet hours') return press(() => choose('Quiet hours', ['Change start', 'Change end'], action => {
              const field = action === 'Change start' ? 'quietStart' : 'quietEnd';
              choose('Quiet hours · WIB', options(local.profile?.[field] ?? ''), time => local.update({ [field]: time }));
            }), 'Quiet hours');
            if (n === 'Row Sub' && last === 'Row Quiet hours') return { content: `${local.profile?.quietStart ?? '22:00'} – ${local.profile?.quietEnd ?? '06:00'} WIB` };
            if (n === 'Notif Note') return { content: 'Daily reminders and saved plans work on this device. Rain alerts use the forecast last loaded in AERIVA.' };
          }
        }
        if (id === 'dCbA4') {
          if (n === 'Widget Intro') return { content: nativeFeatures ? 'On Android, the widget shows your last saved Home forecast.'
            : 'Design preview · the Android widget is not installed in this build.' };
          if (!nativeFeatures && (n === 'Toggle' || n === 'Group Add it to your home screen')) return { hidden: true };
          if (nativeFeatures && n === 'Toggle' && last === 'Row Last updated') return { hidden: true };
          if (nativeFeatures && n === 'Toggle' && last === 'Row Show location') {
            const selected = local.profile?.widgetCity ?? true;
            return { ...press(() => local.update({ widgetCity: !selected }), 'Show location'), selected,
              style: { backgroundColor: selected ? '#F5F5F7' : '#38383A', justifyContent: selected ? 'flex-end' : 'flex-start' } };
          }
          if (n === 'Row Sub' && last === 'Row Show location' && nativeFeatures) return { content: local.profile?.widgetCity ? area : 'Hidden' };
          if (n === 'Row Activity' && nativeFeatures) return press(() => choose('Widget activity', Object.values(activityNames), selected => {
            const widgetActivity = (Object.keys(activityNames) as Activity[]).find(key => activityNames[key] === selected);
            if (widgetActivity) local.update({ widgetActivity });
          }), 'Widget activity');
          if (n === 'Row Sub' && last === 'Row Activity' && nativeFeatures) return {
            content: activityNames[local.profile?.widgetActivity ?? prefs?.activity ?? 'Aktivitas luar ruang'],
          };
          if (n === 'Widget Note') return { content: nativeFeatures
            ? 'The examples above are previews. Open AERIVA to update the installed widget.'
            : 'The sample readings above are not a live forecast.' };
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
          }, n === 'Gear settings' ? 'Gear settings' : 'Manage checklist items');
        }
        if (n === 'Toggle' && /\/Row Haptics\//.test(combined)) return {
          onPress: () => local.update(current => ({ haptics: !current.haptics })), label: 'Haptics',
          selected: Boolean(local.profile?.haptics),
          style: { backgroundColor: local.profile?.haptics ? '#F5F5F7' : '#38383A', justifyContent: local.profile?.haptics ? 'flex-end' : 'flex-start' },
        };
      }
      if (id === 'vUiT9' && n === 'Save' && node.type === 'frame') return press(() => void saveAccountName(), 'Save changes');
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
      if (body) extra = <View style={{ width: '100%', gap: body.gap ?? 16, marginTop: id === ids.home ? 32 : 0 }}>
        {body.children?.filter(child => child.name !== 'Spacer' &&
          (id !== 'ElOZr' || !['Art Title', 'Art Meta'].includes(child.name ?? '')))
          .map(child => <NativeNode key={child.id} node={child} ancestors={[extension, body]} />)}
        {!demoMode && id === 'B6V0UN' && local.hasDetachedData ? <CourtButton label="Clear data from deleted accounts"
          onPress={() => choose('Clear old account data on this device?', ['Clear old account data'], local.discardDetachedData)} /> : null}
      </View>;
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
        afterSubtitle={!demoMode && session && id === ids.discover
          ? <CourtButton label="Jelajahi acara LocalLoop" onPress={() => go('localEvents')} /> : undefined}
        onDismiss={back} notice={hasPenPanel(id) || sessionForm ? errorText : undefined} compactCalendar={compactCalendar} />
      {errorText && !hasPenPanel(id) && !sessionForm ? <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom: 104, padding: 12, borderRadius: 12, backgroundColor: '#2C2C2E' }}>{errorText}</View> : null}
    </View>;
  }
  if (fontError) return <SafeAreaProvider><View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', padding: 24 }}><Text style={{ color: '#FFF' }}>Font could not be loaded. Restart the app.</Text></View></SafeAreaProvider>;
  if (!loaded || !local.ready || !viewReady || !deviceOwnerReady) return <SafeAreaProvider><StatusBar style="light" /><View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#F5F5F7" /></View></SafeAreaProvider>;
  const offlineStart = !legacyUI && deviceOwner && deviceOwner.email === local.email && local.hasPreferences(deviceOwner.email);
  const initial = preview && screens[preview] ? preview : !legacyUI ? (offlineStart ? signedInHome : signedOutHome)
    : Platform.OS !== 'web' ? 'UT7O6' : demoMode && local.email && local.profile?.preferences ? ids.home : ids.login;
  const dismissDeletion = () => { if (!accountBusy) setDeletion(undefined); };
  const confirmDeletion = async () => {
    if (!deletion?.password || !session || accountBusy) return;
    setAccountBusy(true);
    setDeletion({ ...deletion, error: '' });
    try {
      await deleteAccount(session.token, deletion.password);
      if (deviceOwner) {
        await keepRecorderOnSignOut(deviceOwner.owner).catch(() => undefined);
        await forgetDeviceOwner().catch(() => undefined);
        setDeviceOwner(null);
      }
      local.detach();
      setSession(null);
      setDeletion(undefined);
      setPassword(''); setError('');
      if (navigator.isReady()) navigator.resetRoot({ index: 0, routes: [{ name: signedOutHome }] });
    } catch (failure) {
      setDeletion({ password: '', error: failure instanceof ApiError ? failure.message : 'Could not delete your account.' });
    } finally {
      setAccountBusy(false);
    }
  };
  const light = !legacyUI && lightRoutes.has(focusedRoute || initial);
  const updateFocusedRoute = () => {
    if (!navigator.isReady()) return;
    const state = navigator.getRootState();
    if (!state) return;
    const active = state.routes[state.index];
    setFocusedRoute((active?.params as RouteParams | undefined)?.independent ? 'pivotFacilities' : active?.name ?? '');
  };
  return <SafeAreaProvider><StatusBar style={light ? 'dark' : 'light'} />
    <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? light ? 430 : 390 : undefined,
      alignSelf: 'center', backgroundColor: light ? '#FFFFFF' : '#000000' }}>
      <NavigationContainer theme={DarkTheme} ref={navigator} onReady={() => {
        if (offlineStart && deviceOwner) {
          const saved = local.preferencesFor(deviceOwner.email);
          const coordinates = isPoint(saved?.coordinates) ? saved.coordinates : undefined;
           setHomePlace(coordinates ? { area: saved?.area || currentLocation, coordinates, searchedPlace: saved?.searchedPlace === true }
            : saved?.area && Object.hasOwn(referenceAreas, saved.area) ? { area: saved.area } : defaultPlace);
        }
        updateFocusedRoute();
      }} onStateChange={() => { cancelLocation(); updateFocusedRoute(); }}>
        <Stack.Navigator initialRouteName={initial} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' }, animation: 'fade', animationDuration: 200 }}>
          {Object.keys(screens).map(id => <Stack.Screen key={id} name={id} options={{ title: screens[id].name,
            ...(!legacyUI && lightRoutes.has(id) && { contentStyle: { backgroundColor: '#FFFFFF' } }) }}>
            {({ navigation }) => <DesignRoute id={id} navigation={navigation} render={renderScreen} />}
          </Stack.Screen>)}
          {pivotRoutes.map(id => <Stack.Screen key={id} name={id}
            options={{ title: 'AERIVA', contentStyle: { backgroundColor: '#FFFFFF' } }}>
            {({ navigation }) => <DesignRoute id={id} navigation={navigation} render={renderScreen} />}
          </Stack.Screen>)}
          {Object.entries({ courtFacility: 'Detail fasilitas publik', localEvents: 'Acara LocalLoop', localEvent: 'Detail acara',
            visitFacility: 'Pilih fasilitas', visitPreview: 'Rencana kunjungan', pivotFacilities: 'Fasilitas CourtSlot' }).map(([id, title]) =>
            <Stack.Screen key={id} name={id} options={({ route }) => ({ title,
              ...(id === 'pivotFacilities' || route.params?.independent ? { contentStyle: { backgroundColor: colors.canvas } } : {}) })}>
              {({ navigation, route }) => <PartnerLight.Provider value={id === 'pivotFacilities' || Boolean(route.params?.independent)}>
                <DesignRoute id={id} navigation={navigation}
                  render={(id, nav, insets) => renderScreen(id, nav, insets, route.params)} />
              </PartnerLight.Provider>}
            </Stack.Screen>)}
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
      <Modal visible={Boolean(deletion)} transparent onRequestClose={dismissDeletion} animationType="none">
        {deletion && <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 390 : undefined, alignSelf: 'center' }}>
          <PanelLayer label="Delete online account" centered onDismiss={dismissDeletion}
            header={<Text accessibilityRole="header" style={{ ...textStyle, color: '#F5F5F7', fontSize: 20 }}>Delete online account?</Text>}
            footer={<CourtButton label="Cancel" onPress={dismissDeletion} disabled={accountBusy} />}>
            <Text style={textStyle}>This permanently deletes your online account. Local records stay on this device but will no longer be linked to a login.</Text>
            <TextInput accessibilityLabel="Current password" placeholder="Current password" placeholderTextColor="#A1A1A6"
              secureTextEntry autoCapitalize="none" autoCorrect={false} value={deletion.password} editable={!accountBusy}
              onChangeText={value => setDeletion({ password: value, error: '' })}
              style={{ ...textStyle, fontSize: 16, color: '#F5F5F7', minHeight: 48, paddingHorizontal: 12, backgroundColor: '#1C1C1E', borderRadius: 12 }} />
            {deletion.error ? <Text role="alert" style={{ ...textStyle, color: '#FF8299' }}>{deletion.error}</Text> : null}
            <CourtButton label={accountBusy ? 'Deleting…' : 'Permanently delete account'} onPress={() => void confirmDeletion()} disabled={accountBusy || !deletion.password} />
          </PanelLayer>
        </View>}
      </Modal>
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
