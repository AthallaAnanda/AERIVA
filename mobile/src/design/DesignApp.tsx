import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Modal, Platform, Share, Switch, Text, TextInput, View } from 'react-native';
import { DefaultTheme, NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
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
import { ApiError, authenticate, deleteAccount, demoMode, forecastDay, isPoint, referenceAreas, requestPasswordReset, updateAccountName, validateSignIn } from '../ApiService';
import type { CourtSlot, Point, UserSession } from '../ApiService';
import { defaults, localClock, localDay, toggle as toggleItem } from '../domain';
import { useLocalProfile } from '../local';
import { PanelLayer } from './PanelLayer';
import { getDevicePoint } from './deviceLocation';
import { useLiveForecast } from './liveForecast';
import { CourtButton, CourtFacilities, CourtFacilityDetail, PartnerLight } from './CourtFacilities';
import { LocalEventDetail, LocalEvents } from './LocalEvents';
import { commuteOptions } from './CommuteDropdown';
import { alertNames, alertSchedule } from './alertSchedule';
import { deviceAlertPermission, supportsDeviceAlerts, syncDeviceAlerts } from './deviceAlerts';
import { publishForecastWidget } from './forecastWidget';
import { activityNames, dayMs, plansForDay, suggestedTimes } from './activityFlow';
import { PivotApp } from '../pivot/PivotApp';
import { AccountButton, AccountField, AccountMessage, AccountScreen, AccountWelcome } from '../pivot/AccountUI';
import { ForecastAreaScreen, OnboardingScreen } from '../pivot/OnboardingScreen';
import { SignupScreen } from '../pivot/SignupScreen';
import { ChangePasswordScreen, PrivacyAccountScreen, ResetPasswordScreen } from '../pivot/ResetPasswordScreen';
import { colors, Label, Page } from '../pivot/PivotUI';
import { AnimatedSplash } from '../pivot/AnimatedSplash';
import { bindDeviceOwner, forgetDeviceOwner, loadDeviceOwner } from '../pivot/deviceOwner';
import type { RecordingIdentity } from '../pivot/recordingIdentity';
import { keepRecorderOnSignOut } from '../pivot/useRecorder';

type RouteParams = { facilityId?: string; eventId?: number; slot?: CourtSlot; independent?: boolean };
type Routes = Record<string, RouteParams | undefined>;
const Stack = createNativeStackNavigator<Routes>();
type Navigation = NativeStackNavigationProp<Routes>;
type Insets = ReturnType<typeof useSafeAreaInsets>;

function DesignRoute({ id, navigation, render }: {
  id: string; navigation: Navigation; render: (id: string, navigation: Navigation, insets: Insets) => React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return render(id, navigation, insets);
}

const defaultArea = 'Kebayoran Baru, Jakarta Selatan';
type Place = { area: string; coordinates?: Point; searchedPlace?: boolean };
const defaultPlace: Place = { area: defaultArea };
const currentLocation = 'Current location';
const areaCity = (area: string) => area.includes('Bandung') ? 'Bandung' as const
  : area.includes('Surabaya') ? 'Surabaya' as const : 'Jakarta' as const;

const fonts = { Inter_400Regular, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold, Inter_900Black };
const signedInHome = 'pivot';
const signedOutHome = 'pivotWelcome';
const appRoutes = [
  'pivot', 'pivotWelcome', 'login', 'register', 'reset',
  'pivotSetup', 'pivotArea', 'pivotAccount', 'pivotChangePassword', 'pivotNotifications', 'pivotReset',
] as const;
const modalTextStyle = { fontFamily: 'Inter_400Regular', color: '#A1A1A6', fontSize: 14 };

export default function DesignApp() {
  const [loaded, fontError] = useFonts(fonts);
  const local = useLocalProfile();
  const navigator = useNavigationContainerRef<Routes>();
  const [session, setSession] = useState<UserSession | null>(null);
  const [deviceOwner, setDeviceOwner] = useState<RecordingIdentity | null>(null);
  const [deviceOwnerReady, setDeviceOwnerReady] = useState(Platform.OS === 'web');
  const [splashDone, setSplashDone] = useState(false);
  const leavingAccount = useRef(false);
  const [signingIn, setSigningIn] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [deletion, setDeletion] = useState<{ password: string; error: string }>();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [accountNotice, setAccountNotice] = useState('');
  const [resetRequested, setResetRequested] = useState(false);
  const [homePlace, setHomePlace] = useState<Place>(defaultPlace);
  const area = homePlace.area;
  const setArea = (nextArea: string) => setHomePlace({ area: nextArea });
  const forecast = useLiveForecast(session?.token, area, forecastDay(0), homePlace.coordinates);
  const locationRequest = useRef<symbol | undefined>(undefined);
  const cancelLocation = () => { locationRequest.current = undefined; };
  const [choice, setChoice] = useState<{ title: string; options: string[]; pick: (value: string) => void } | { title: string; message: string }>();
  const [alertsAllowed, setAlertsAllowed] = useState(false);
  const nativeFeatures = supportsDeviceAlerts && !demoMode;
  const nowProfile = session ? local.profile : undefined;
  const currentForecast = !forecast.error ? forecast.data : undefined;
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
    if (!nowProfile && local.email) return;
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
    if (Platform.OS === 'web') return;
    let active = true;
    void loadDeviceOwner().then(owner => { if (active) setDeviceOwner(owner); }).catch(() => undefined)
      .finally(() => { if (active) setDeviceOwnerReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!session) return;
    const expiry = setTimeout(() => {
      setSession(null);
      setError('Your session has ended. Log in again.');
      if (navigator.isReady()) {
        if (!deviceOwner) navigator.resetRoot({ index: 0, routes: [{ name: 'login' }] });
        else if (navigator.getRootState()?.routes.at(-1)?.name !== 'pivot') {
          navigator.resetRoot({ index: 0, routes: [{ name: signedInHome }] });
        }
      }
    }, Math.max(0, session.expiresAt - Date.now()));
    return () => clearTimeout(expiry);
  }, [session, navigator, deviceOwner]);

  function renderScreen(id: string, navigation: Navigation, insets: Insets, params?: RouteParams) {
    const go = (target: string) => { setError(''); navigation.navigate(target); };
    const offlineOwner = deviceOwner?.email === local.email ? deviceOwner : null;
    const signedIn = Boolean(session || offlineOwner);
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
          if (deviceOwner) {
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

    const { facilityId, eventId } = params ?? {};
    const partnerPage = session && { token: session.token, signInAgain: () => go('login'), back, top: insets.top, bottom: insets.bottom };
    if (id === 'localEvents') return partnerPage && <LocalEvents {...partnerPage} independent
      select={nextId => navigation.navigate('localEvent', { eventId: nextId, independent: true })} />;
    if (id === 'localEvent') return partnerPage && eventId ? <LocalEventDetail key={eventId} {...partnerPage} id={eventId} independent
      target={{
        saved: Boolean(local.profile?.calendarEvents?.some(event => event.id === eventId)), error: local.error,
        toggle: event => local.update(profile => {
          const entries = profile.calendarEvents ?? [];
          if (entries.some(entry => entry.id === event.id)) return { calendarEvents: entries.filter(entry => entry.id !== event.id) };
          if (!event.time || Date.parse(event.time.end) <= Date.now()) return {};
          return { calendarEvents: [...entries,
            { id: event.id, title: event.title, start: Date.parse(event.time.start), end: Date.parse(event.time.end) }] };
        }),
      }}
      chooseArea={pick => setChoice({ title: 'Pilih distrik outlook', options: Object.keys(referenceAreas), pick })} /> : null;
    if (id === 'pivotFacilities') return partnerPage && <Page title="Public facilities" subtitle="CourtSlot · Public catalog"
      back={back} backLabel="Kembali ke Explore">
      <CourtFacilities {...partnerPage} independent
        selectFacility={nextId => navigation.navigate('courtFacility', { facilityId: nextId, independent: true })} />
    </Page>;
    if (id === 'courtFacility') return partnerPage && facilityId ? <CourtFacilityDetail
      key={facilityId} id={facilityId} {...partnerPage} independent /> : null;

    const nextPlan = Array.from({ length: 7 }, (_, index) => plansForDay(local.profile, localDay(Date.now() + index * dayMs)))
      .flat().filter(plan => plan.end > Date.now()).sort((a, b) => a.start - b.start)[0];
    const choose = (title: string, options: string[], pick: (value: string) => void) => setChoice({ title, options, pick });
    const locate = async (accept: (place: Place) => void) => {
      if (locationRequest.current) return;
      const request = Symbol();
      locationRequest.current = request;
      setError('');
      try {
        const coordinates = await getDevicePoint();
        if (locationRequest.current !== request || !navigation.isFocused()) return;
        if (!coordinates) { setError('Location permission denied. Choose an area manually.'); return; }
        if (!isPoint(coordinates)) throw new Error('Invalid position');
        accept({ area: currentLocation, coordinates, searchedPlace: undefined });
      } catch {
        if (locationRequest.current === request && navigation.isFocused()) {
          setError('Location could not be read. Choose an area manually.');
        }
      } finally {
        if (locationRequest.current === request) cancelLocation();
      }
    };

    if (id === 'pivotWelcome') return <AccountWelcome
      signIn={() => go('login')} signUp={() => { setAccountNotice(''); go('register'); }} />;
    if (id === 'register') {
      const returnToLogin = () => navigation.reset({ index: 1, routes: [{ name: signedOutHome }, { name: 'login' }] });
      return <SignupScreen back={back} signIn={returnToLogin} completed={address => {
        setEmail(address); setPassword(''); setError('');
        setAccountNotice('Account created. Log in with the password you just created.');
        returnToLogin();
      }} />;
    }
    if (id === 'pivotSetup') return session && <OnboardingScreen key={session.email} name={session.name}
      initialArea={area} cancel={navigation.canGoBack() ? back : signOut} finish={({ area: nextArea, priorities, favorites, reminders }) => {
        setArea(nextArea);
        const favorite = favorites[0];
        const activity = favorite === 'Cycling' || favorite === 'Indoor cycling' ? 'Bersepeda'
          : favorite?.includes('running') ? 'Lari'
          : favorite === 'Brisk walking' || favorite === 'Hiking' ? 'Jalan kaki' : 'Aktivitas luar ruang';
        local.update({ preferences: { ...defaults, area: nextArea, city: areaCity(nextArea), activity, activities: favorites,
          sensitivity: priorities.filter(key => key !== 'rain'), forecastPriorities: priorities, activityReminders: reminders } });
        navigation.reset({ index: 0, routes: [{ name: signedInHome }] });
      }} />;
    if (id === 'pivotArea') return <ForecastAreaScreen current={area} back={back} select={nextArea => {
      setArea(nextArea);
      local.update(current => ({ preferences: { ...(current.preferences ?? defaults), area: nextArea, city: areaCity(nextArea), coordinates: undefined, searchedPlace: undefined } }));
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
      openCalendarEvent={nextId => session ? navigation.navigate('localEvent', { eventId: nextId, independent: true }) : go('login')}
      openFacility={nextId => session ? navigation.navigate('courtFacility', { facilityId: nextId, independent: true }) : go('login')}
      removeCalendarEvent={nextId => local.update(current => ({
        calendarEvents: (current.calendarEvents ?? []).filter(event => event.id !== nextId),
      }))}
      signOut={signOut} signInAgain={() => go('login')} notice={error} chooseArea={place => {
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
        if ((screen === 'events' || screen === 'facilities' || screen === 'profile') && !session && offlineOwner) go('login');
        else if (screen === 'events') navigation.navigate('localEvents', { independent: true });
        else if (screen === 'facilities') navigation.navigate('pivotFacilities');
        else if (screen === 'profile') { setName(session?.name ?? ''); go('pivotAccount'); }
        else go('pivotNotifications');
      }} />;

    const signIn = async () => {
      if (signingIn) return;
      const issue = validateSignIn(email, password);
      if (issue) { setError(issue.message); return; }
      const account = email.trim().toLowerCase();
      setSigningIn(true);
      setError('');
      setAccountNotice('');
      try {
        const user = await authenticate(account, password);
        if (Platform.OS !== 'web') {
          if (deviceOwner) await keepRecorderOnSignOut(deviceOwner.owner);
          setDeviceOwner(await bindDeviceOwner(user));
        }
        local.signIn(user.email, user.name);
        const saved = local.preferencesFor(user.email);
        const coordinates = isPoint(saved?.coordinates) ? saved.coordinates : undefined;
        setHomePlace(coordinates ? { area: saved?.area || currentLocation, coordinates, searchedPlace: saved?.searchedPlace === true }
          : saved?.area && Object.hasOwn(referenceAreas, saved.area) ? { area: saved.area } : defaultPlace);
        setSession(user);
        setEmail(user.email);
        setName(user.name);
        setPassword('');
        navigation.reset({ index: 0, routes: [{ name: local.hasPreferences(user.email) ? signedInHome : 'pivotSetup' }] });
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
        setResetRequested(true);
      } catch (failure) {
        setError(failure instanceof ApiError && [404, 503].includes(failure.status)
          ? 'Password recovery is unavailable right now.'
          : failure instanceof ApiError ? failure.message : 'Could not request a reset link.');
      } finally {
        setAccountBusy(false);
      }
    };

    if (id === 'login') return <AccountScreen title="Log in to AERIVA" back={signingIn ? undefined : () => {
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
        setPassword(''); setResetRequested(false); go('reset');
      }} />
      <AccountButton label="Create an account" variant="outline" disabled={signingIn} onPress={() => {
        setPassword(''); setAccountNotice(''); go('register');
      }} />
    </AccountScreen>;

    if (id === 'pivotReset') return <ResetPasswordScreen close={back}
      login={() => { setResetRequested(false); navigation.popTo('login'); }}
      requestLink={() => { setResetRequested(false); back(); }} />;

    if (id === 'reset') return resetRequested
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
      if (accountBusy || !session) return;
      const value = name.trim();
      if (!value || value.length > 100) { setError('Enter a name with 1–100 characters.'); return; }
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

    if (id === 'pivotAccount') return session && <PrivacyAccountScreen email={session.email} name={name} onNameChange={setName}
      busy={accountBusy} error={error} back={back} onSaveName={() => void saveAccountName()}
      onChangePassword={() => { setError(''); go('pivotChangePassword'); }}
      onOnboarding={() => go('pivotSetup')}
      onExport={() => void exportProfile()}
      onPermissions={() => void Linking.openSettings().catch(() => setError('Open permissions in device settings.'))}
      onDelete={() => setDeletion({ password: '', error: '' })} />;

    if (id === 'pivotChangePassword') return session && <ChangePasswordScreen token={session.token} back={back} onUpdated={() => {
      setSession(null);
      setAccountNotice('Password updated. Log in with your new password.');
      navigation.reset({ index: 1, routes: [{ name: signedOutHome }, { name: 'login' }] });
    }} />;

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

    return null;
  }

  if (fontError) return <SafeAreaProvider><View style={{ flex: 1, backgroundColor: colors.canvas, justifyContent: 'center', padding: 24 }}>
    <Text style={{ color: colors.ink }}>Font could not be loaded. Restart the app.</Text>
  </View></SafeAreaProvider>;
  const appReady = Boolean(loaded && local.ready && deviceOwnerReady);
  const offlineStart = Boolean(appReady && deviceOwner && deviceOwner.email === local.email && local.hasPreferences(deviceOwner.email));
  const initial = offlineStart ? signedInHome : signedOutHome;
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

  return <SafeAreaProvider><StatusBar style="dark" />
    <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 430 : undefined, alignSelf: 'center', backgroundColor: colors.canvas }}>
      {appReady ? <>
      <NavigationContainer theme={DefaultTheme} ref={navigator} onReady={() => {
        if (offlineStart && deviceOwner) {
          const saved = local.preferencesFor(deviceOwner.email);
          const coordinates = isPoint(saved?.coordinates) ? saved.coordinates : undefined;
          setHomePlace(coordinates ? { area: saved?.area || currentLocation, coordinates, searchedPlace: saved?.searchedPlace === true }
            : saved?.area && Object.hasOwn(referenceAreas, saved.area) ? { area: saved.area } : defaultPlace);
        }
      }} onStateChange={cancelLocation}>
        <Stack.Navigator initialRouteName={initial} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas }, animation: 'fade', animationDuration: 200 }}>
          {appRoutes.map(id => <Stack.Screen key={id} name={id} options={{ title: 'AERIVA', contentStyle: { backgroundColor: colors.canvas } }}>
            {({ navigation }) => <DesignRoute id={id} navigation={navigation} render={renderScreen} />}
          </Stack.Screen>)}
          {Object.entries({ courtFacility: 'Detail fasilitas publik', localEvents: 'Acara LocalLoop', localEvent: 'Detail acara',
            pivotFacilities: 'Fasilitas CourtSlot' }).map(([id, title]) =>
            <Stack.Screen key={id} name={id} options={{ title, contentStyle: { backgroundColor: colors.canvas } }}>
              {({ navigation, route }) => <PartnerLight.Provider value={true}>
                <DesignRoute id={id} navigation={navigation}
                  render={(routeId, nav, insets) => renderScreen(routeId, nav, insets, route.params)} />
              </PartnerLight.Provider>}
            </Stack.Screen>)}
        </Stack.Navigator>
      </NavigationContainer>
      <Modal visible={Boolean(deletion)} transparent onRequestClose={dismissDeletion} animationType="none">
        {deletion && <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 430 : undefined, alignSelf: 'center' }}>
          <PanelLayer label="Delete online account" centered onDismiss={dismissDeletion}
            header={<Text accessibilityRole="header" style={{ ...modalTextStyle, color: '#F5F5F7', fontSize: 20, fontFamily: 'Inter_700Bold' }}>Delete online account?</Text>}
            footer={<CourtButton label="Cancel" onPress={dismissDeletion} disabled={accountBusy} />}>
            <Text style={modalTextStyle}>This permanently deletes your online account. Local records stay on this device but will no longer be linked to a login.</Text>
            <TextInput accessibilityLabel="Current password" placeholder="Current password" placeholderTextColor="#A1A1A6"
              secureTextEntry autoCapitalize="none" autoCorrect={false} value={deletion.password} editable={!accountBusy}
              onChangeText={value => setDeletion({ password: value, error: '' })}
              style={{ ...modalTextStyle, fontSize: 16, color: '#F5F5F7', minHeight: 48, paddingHorizontal: 12, backgroundColor: '#1C1C1E', borderRadius: 12 }} />
            {deletion.error ? <Text role="alert" style={{ ...modalTextStyle, color: '#FF8299' }}>{deletion.error}</Text> : null}
            <CourtButton label={accountBusy ? 'Deleting…' : 'Permanently delete account'} onPress={() => void confirmDeletion()} disabled={accountBusy || !deletion.password} />
          </PanelLayer>
        </View>}
      </Modal>
      <Modal visible={Boolean(choice)} transparent onRequestClose={dismissChoice} animationType="none">
        {choice && <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 430 : undefined, alignSelf: 'center' }}>
          <PanelLayer label={choice.title} centered={'message' in choice} onDismiss={dismissChoice}
            header={<Text accessibilityRole="header" style={{ ...modalTextStyle, color: '#F5F5F7', fontSize: 20, fontFamily: 'Inter_600SemiBold' }}>{choice.title}</Text>}
            footer={<CourtButton label={'message' in choice ? 'Close' : 'Cancel'} onPress={dismissChoice} />}>
            {'message' in choice ? <Text style={modalTextStyle}>{choice.message}</Text>
              : choice.options.map(option => <CourtButton key={option} label={option} onPress={() => {
                dismissChoice(); choice.pick(option);
              }} />)}
          </PanelLayer>
        </View>}
      </Modal>
      </> : null}
      {!splashDone && <AnimatedSplash ready={appReady} fontLoaded={Boolean(loaded)} onFinish={() => setSplashDone(true)} />}
    </View>
  </SafeAreaProvider>;
}
