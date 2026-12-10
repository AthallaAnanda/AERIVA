import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { forecastDay, referenceAreas } from '../ApiService';
import type { LiveOutlookData, Point as Coordinates } from '../ApiService';
import { localDay } from '../domain';
import type { PlannedActivity, ProfileData } from '../domain';
import { Button, colors, Dock, Label, Note, Page, Row, styles } from './PivotUI';
import type { Tab } from './PivotUI';
import { sports } from './recordingModel';
import type { ForecastSnapshot, Intervals, Point, Sport } from './recordingModel';
import { ManualScreen, RecorderStatus, RecordPrep, RecordingScreen, SavedScreen } from './RecordingScreens';
import { useRecorder } from './useRecorder';
import type { Recorder } from './useRecorder';
import type { RecordingIdentity } from './recordingIdentity';
import { PlansScreen, WeatherScreen } from './PlanningScreens';
import type { PlanSeed } from './PlanningScreens';
import { LocalRouteScreen, LocalRoutesScreen, useLocalRoute } from './RouteScreens';
import { useLiveForecast } from '../design/liveForecast';
import { ImportActivityScreen, TrainingScreen } from './TrainingScreens';
import { CommunityScreen } from './CommunityScreen';
import { HomeScreen } from './HomeScreen';
import { ActivityScreen, ExploreScreen, MonthlyGoalScreen, ProfileScreen } from './MainTabScreens';
import { ComfortScreen, ShareActivityScreen, SplitScreen } from './ActivityExtras';
import type { summarizeRouteAir } from './routeAir';
import type { MapPlace } from './placeSearch';

type Place = { area: string; coordinates?: Coordinates };
type PrepParams = { planId?: string; routeId?: string; place?: Place; intervals?: Intervals };
type Routes = { Tabs: undefined; Sport: undefined; RecordPrep: PrepParams | undefined; Weather: undefined;
  Plans: PlanSeed; Recording: undefined; Manual: undefined; Saved: { id: string }; LocalRoutes: undefined; LocalRoute: { id: string };
  Devices: undefined; ImportActivity: undefined; Training: undefined; Community: undefined; MonthlyGoal: undefined;
  Comfort: { id: string }; Splits: { id: string; air?: ReturnType<typeof summarizeRouteAir> }; Share: { id: string; aq?: number };
  FeatureStatus: { kind: keyof typeof featureStatus } };
const Stack = createNativeStackNavigator<Routes>();
const featureStatus = {
  challenges: { title: 'Segments & challenges', subtitle: 'No competitions available', note: 'There are no verified segments or challenges to join in this build. Your activities are not submitted to any leaderboard.' },
  live: { title: 'Live location', subtitle: 'Off', note: 'Live sharing is unavailable in this build. Your device does not send a location or tracking link from this screen.' },
  companion: { title: 'Web companion', subtitle: 'Read-only', note: 'No synced activities are available. Activities saved only on this device do not appear here.' },
};
type Forecast = { data?: LiveOutlookData; error?: Error; loading: boolean; reload: () => void };
type ExternalScreen = 'plans' | 'events' | 'facilities' | 'profile' | 'notifications' | 'manual' | 'history';
type Props = {
  name: string; area: string; profile?: ProfileData; forecast: Forecast; nextPlan?: PlannedActivity;
  openExternal: (screen: ExternalScreen) => void; locate: () => void; chooseArea: (place: MapPlace) => void; signOut: () => void;
  identity?: RecordingIdentity | null; remote?: boolean; signInAgain: () => void; notice?: string;
  token?: string; coordinates?: Coordinates; privatePosition?: boolean; savePlan: (plan: PlannedActivity, replacing?: string) => void;
  removePlan: (id: string) => void; planError?: string;
  openCalendarEvent: (id: number) => void; openFacility: (id: string) => void; removeCalendarEvent: (id: number) => void;
};
const sportsForPlan = (kind: string): Sport => kind === 'Bersepeda' ? 'Cycling' : kind === 'Jalan kaki' ? 'Brisk walking' : 'Road running';
const planSport = (plan: PlannedActivity) => sports.find(value => value === plan.sport) ?? sportsForPlan(plan.activity);
const planPlace = (plan: PlannedActivity) => plan.area ? { area: plan.area, coordinates: plan.coordinates } : undefined;
const placePoint = ({ area, coordinates }: Place) => coordinates ?? (Object.hasOwn(referenceAreas, area) ? referenceAreas[area] : undefined);

export function PivotApp(props: Props) {
  const [tab, setTab] = useState<Tab>('Home');
  const [sport, setSport] = useState<Sport>(() => sports.find(value => value === props.profile?.preferences?.activities?.[0])
    ?? sportsForPlan(props.profile?.preferences?.activity ?? ''));
  const [confirmImport, setConfirmImport] = useState(false);
  const recorder = useRecorder(props.identity?.owner);
  const featuredRoute = useLocalRoute(recorder, tab === 'Explore' ? recorder.routes[0]?.id : undefined);
  const { area, forecast, openExternal } = props;
  const areaPoint = placePoint(props);
  const nextPlan = !recorder.history.some(row => row.planId && row.planId === props.nextPlan?.id) ? props.nextPlan : undefined;
  return <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
    <Stack.Screen name="Tabs">
      {({ navigation }) => {
        const record = () => recorder.draft ? navigation.navigate('Recording') : navigation.navigate('RecordPrep');
        const plans = (calendar: boolean, day?: string) =>
          navigation.navigate('Plans', { area, coordinates: props.coordinates, create: !calendar, calendar, day });
        const openRoute = (id: string) => navigation.navigate('LocalRoute', { id });
        return <View style={styles.page}>
          {tab === 'Home' ? <HomeScreen area={area} centre={areaPoint} position={props.privatePosition ? props.coordinates : undefined} nextPlan={nextPlan}
            forecast={forecast} sport={sport} route={recorder.routes[0]} controls={{ locate: props.locate, chooseArea: props.chooseArea,
              chooseSport: () => navigation.navigate('Sport'), record, weather: () => navigation.navigate('Weather'), plans: () => plans(false),
              calendar: () => plans(true, nextPlan ? localDay(nextPlan.start) : undefined), openRoute }} />
             : tab === 'Explore' ? <ExploreScreen area={area} centre={props.privatePosition ? undefined : areaPoint} route={featuredRoute.route}
              token={props.token} openEvent={props.openCalendarEvent} openFacility={props.openFacility} signInAgain={props.signInAgain}
              select={kind => kind === 'routes' ? navigation.navigate('LocalRoutes') : openExternal(kind)}
               openRoute={openRoute} community={() => navigation.navigate('Community')} challenges={() => navigation.navigate('FeatureStatus', { kind: 'challenges' })} />
             : tab === 'Activity' ? <ActivityScreen history={recorder.history} hasDraft={Boolean(recorder.draft)} record={record}
               loading={recorder.loading} monthlyGoal={recorder.monthlyGoal}
               editGoal={recorder.enabled && !recorder.loading ? () => navigation.navigate('MonthlyGoal') : undefined}
               calendar={() => plans(true)} training={() => navigation.navigate('Training')} manual={() => recorder.enabled ? navigation.navigate('Manual') : openExternal('manual')}
               devices={() => navigation.navigate('Devices')} open={id => navigation.navigate('Saved', { id })}>
              {nextPlan && <Row title="Prepare next planned activity" onPress={() => {
                if (recorder.draft) return record();
                setSport(planSport(nextPlan));
                navigation.navigate('RecordPrep', { planId: nextPlan.id, routeId: nextPlan.routeId, place: planPlace(nextPlan) });
              }} />}
              {recorder.enabled && recorder.error && <Button secondary onPress={() => void recorder.reload()}>Reload local activities</Button>}
              {!recorder.enabled && Boolean(props.profile?.sessions.length) && <Row title="Previous activity log" onPress={() => openExternal('history')} />}
              {recorder.enabled && !!props.profile?.sessions.length && (!confirmImport
                ? <Row title="Copy previous activity log" subtitle="Optional · The original stays on this device" onPress={() => setConfirmImport(true)} />
                : <><Label muted>Only continue if the older manual entries on this device are yours.</Label>
                  <Button disabled={recorder.busy} onPress={() => void recorder.importLegacy(props.identity!.email, props.profile!.sessions)
                    .then(result => { if (result !== undefined) setConfirmImport(false); })}>Confirm copy of my log</Button>
                  <Button secondary onPress={() => setConfirmImport(false)}>Cancel copy</Button></>)}
              <RecorderStatus recorder={recorder} />
            </ActivityScreen> : <ProfileScreen name={props.name} area={area} history={recorder.history}
              weather={() => navigation.navigate('Weather')} privacy={() => openExternal('profile')} notifications={() => openExternal('notifications')}
               imports={() => navigation.navigate('Devices')} community={() => navigation.navigate('Community')}
               companion={() => navigation.navigate('FeatureStatus', { kind: 'companion' })}
               live={() => navigation.navigate('FeatureStatus', { kind: 'live' })}
              activity={() => setTab('Activity')} signOut={props.signOut} signIn={!props.remote ? props.signInAgain : undefined} notice={props.notice} />}
          <Dock tab={tab} select={setTab} record={record} />
        </View>;
      }}
    </Stack.Screen>
    <Stack.Screen name="Sport" options={{ presentation: 'modal' }}>
      {({ navigation }) => <Page title="Choose a sport" back={navigation.goBack}>
        {sports.map(value => <Row key={value} title={value} subtitle={sport === value ? 'Selected' : undefined}
          onPress={() => { setSport(value); navigation.goBack(); }} />)}
      </Page>}
    </Stack.Screen>
    <Stack.Screen name="RecordPrep" options={{ presentation: 'modal' }}>
      {({ navigation, route }) => <PrepRoute recorder={recorder} sport={sport} selectSport={setSport} params={route.params}
        home={{ area, coordinates: props.coordinates }} privatePosition={props.privatePosition}
        homeForecast={forecast} token={props.token}
        choose={() => navigation.navigate('Sport')} back={navigation.goBack} open={() => navigation.replace('Recording')}
        manual={() => navigation.replace('Manual')} />}
    </Stack.Screen>
    <Stack.Screen name="Recording" options={{ presentation: 'modal', gestureEnabled: false }}>
      {({ navigation }) => <RecordingScreen recorder={recorder} token={props.token} back={navigation.goBack} saved={id => {
        setTab('Activity'); navigation.replace('Saved', { id });
      }} />}
    </Stack.Screen>
    <Stack.Screen name="Manual" options={{ presentation: 'modal' }}>
      {({ navigation }) => recorder.enabled && <ManualScreen sport={sport} recorder={recorder} back={navigation.goBack}
        saved={id => { setTab('Activity'); navigation.replace('Saved', { id }); }} />}
    </Stack.Screen>
    <Stack.Screen name="ImportActivity">
      {({ navigation }) => <ImportActivityScreen sport={sport} recorder={recorder} back={navigation.goBack} saved={id => {
        setTab('Activity'); navigation.replace('Saved', { id });
      }} />}
    </Stack.Screen>
    <Stack.Screen name="Devices">
      {({ navigation }) => <Page title="Devices & imports" subtitle="Manage where activity data comes from." back={navigation.goBack}>
        <Row title="Bluetooth heart-rate sensor" subtitle="Pair in Recording options during a native recording." />
        <Row title="Health connectors" subtitle="No external health account is connected in this build." />
        <Row title="Import activity file" subtitle="GPX, TCX or FIT · Saved privately"
          onPress={() => navigation.navigate('ImportActivity')} />
      </Page>}
    </Stack.Screen>
    <Stack.Screen name="MonthlyGoal">
      {({ navigation }) => <MonthlyGoalScreen recorder={recorder} back={navigation.goBack} />}
    </Stack.Screen>
    <Stack.Screen name="Training">
      {({ navigation }) => <TrainingScreen sport={sport} recorder={recorder} history={recorder.history} back={navigation.goBack}
        prepare={(sport, intervals) => {
          if (recorder.draft) return navigation.navigate('Recording');
          setSport(sport); navigation.navigate('RecordPrep', { intervals });
        }} />}
    </Stack.Screen>
    <Stack.Screen name="Community">
      {({ navigation }) => <CommunityScreen token={props.token} recorder={recorder} back={navigation.goBack} />}
    </Stack.Screen>
    <Stack.Screen name="FeatureStatus">
      {({ navigation, route }) => {
        const info = featureStatus[route.params.kind];
        return <Page title={info.title} subtitle={info.subtitle} back={navigation.goBack}><Note>{info.note}</Note></Page>;
      }}
    </Stack.Screen>
    <Stack.Screen name="Saved">
      {({ navigation, route }) => <SavedRoute key={route.params.id} id={route.params.id} recorder={recorder} back={navigation.goBack}
        token={props.token} openRoute={id => navigation.navigate('LocalRoute', { id })} community={() => navigation.navigate('Community')}
        checkIn={() => navigation.navigate('Comfort', { id: route.params.id })}
        share={aq => navigation.navigate('Share', { id: route.params.id, aq })}
        splits={air => navigation.navigate('Splits', { id: route.params.id, air })} />}
    </Stack.Screen>
    <Stack.Screen name="Share">
      {({ navigation, route }) => {
        const activity = recorder.history.find(row => row.id === route.params.id);
        return activity ? <ShareActivityScreen key={activity.id} activity={activity} aq={route.params.aq} back={navigation.goBack}
          community={() => navigation.navigate('Community')} />
          : <Page title="Activity unavailable" back={navigation.goBack}><Label muted>This activity is not saved on this device.</Label></Page>;
      }}
    </Stack.Screen>
    <Stack.Screen name="Comfort">
      {({ navigation, route }) => {
        const activity = recorder.history.find(row => row.id === route.params.id);
        return activity ? <ComfortScreen activity={activity} recorder={recorder} back={navigation.goBack} />
          : <Page title="Activity unavailable" back={navigation.goBack}><Label muted>This activity is not saved on this device.</Label></Page>;
      }}
    </Stack.Screen>
    <Stack.Screen name="Splits">
      {({ navigation, route }) => {
        const activity = recorder.history.find(row => row.id === route.params.id);
        return activity ? <SplitScreen activity={activity} air={route.params.air} back={navigation.goBack} />
          : <Page title="Activity unavailable" back={navigation.goBack}><Label muted>This activity is not saved on this device.</Label></Page>;
      }}
    </Stack.Screen>
    <Stack.Screen name="Weather">
      {({ navigation }) => <WeatherScreen area={area} coordinates={props.coordinates} token={props.token} sport={sport}
        priorities={props.profile?.preferences?.sensitivity} back={navigation.goBack}
        plan={day => navigation.navigate('Plans', { area, coordinates: props.coordinates, day, create: true })} />}
    </Stack.Screen>
    <Stack.Screen name="Plans">
      {({ navigation, route }) => <PlansScreen token={props.token} seed={route.params} sport={sport} profile={props.profile}
        history={recorder.history}
        back={navigation.goBack} save={props.savePlan} remove={props.removePlan} notice={props.planError}
        routines={() => openExternal('plans')} openEvent={props.openCalendarEvent} removeEvent={props.removeCalendarEvent} routes={recorder.routes}
        record={plan => {
          if (recorder.draft) return navigation.navigate('Recording');
          setSport(planSport(plan));
          navigation.navigate('RecordPrep', { planId: plan.id, routeId: plan.routeId, place: planPlace(plan) });
        }} />}
    </Stack.Screen>
    <Stack.Screen name="LocalRoutes">
      {({ navigation }) => <LocalRoutesScreen recorder={recorder} back={navigation.goBack} open={id => navigation.navigate('LocalRoute', { id })} />}
    </Stack.Screen>
    <Stack.Screen name="LocalRoute">
      {({ navigation, route }) => <LocalRouteScreen key={route.params.id} id={route.params.id} recorder={recorder} back={navigation.goBack}
        prepare={saved => {
          if (recorder.draft) return navigation.navigate('Recording');
          setSport(sports.find(value => value === saved.sport) ?? sport);
          navigation.navigate('RecordPrep', { routeId: saved.id });
        }} />}
    </Stack.Screen>
  </Stack.Navigator>;
}

function PrepRoute({ params, home, privatePosition, homeForecast, token, ...controls }: Pick<React.ComponentProps<typeof RecordPrep>,
  'recorder' | 'sport' | 'selectSport' | 'choose' | 'back' | 'open' | 'manual'> & {
  params?: PrepParams; home: Place; privatePosition?: boolean; homeForecast: Forecast; token?: string;
}) {
  const place = params?.place ?? home;
  const specific = Boolean(params?.place);
  const alternative = useLiveForecast(specific ? token : undefined, place.area, forecastDay(0), place.coordinates);
  const data = specific ? alternative.data : homeForecast.data;
  const period = data?.periods[0], generatedAt = data?.generatedAt;
  const snapshot: ForecastSnapshot | undefined = period && generatedAt && Object.values(period.values).some(value => value != null)
    ? { area: place.area, generatedAt, forHour: period.start, aq: period.values.air, pm25: period.values.pm25,
      heat: period.values.heat, rainChance: period.values.rainChance, uv: period.values.uv } : undefined;
  const centre = placePoint(place);
  const publicArea = specific ? !place.coordinates : !privatePosition;
  const outlook = { area: place.area, publicPoint: publicArea ? centre : undefined, generatedAt: data?.generatedAt,
    hours: data?.periods.map(({ start, values }) => ({ at: start, aq: values.air, heat: values.heat, rain: values.rainChance })) ?? [] };
  return <RecordPrep {...controls} area={place.area} centre={centre} publicArea={publicArea} forecast={snapshot} outlook={outlook} planId={params?.planId}
    routeId={params?.routeId} intervals={params?.intervals} />;
}

function SavedRoute({ id, recorder, ...props }: Pick<React.ComponentProps<typeof SavedScreen>,
  'recorder' | 'back' | 'token' | 'openRoute' | 'community' | 'checkIn' | 'splits' | 'share'> & { id: string }) {
  const [points, setPoints] = useState<Point[]>([]);
  const [readError, setReadError] = useState(false);
  const load = recorder.loadTrace;
  useEffect(() => {
    let open = true;
    void load(id).then(data => { if (open) setPoints(data); }).catch(() => { if (open) setReadError(true); });
    return () => { open = false; };
  }, [id, load]);
  if (readError) return <Page title="Activity trace could not be opened" back={props.back}><Label muted>No local data was removed.</Label></Page>;
  return <SavedScreen activity={recorder.history.find(row => row.id === id)} points={points} recorder={recorder} {...props} />;
}
