import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Bell, Bike, Calendar, CalendarDays, ChevronRight, CloudSun, LocateFixed, Lock, LogOut, MapPin, Monitor, Search, Smartphone, Trophy, Users, Watch, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { ApiError, getLocalEvents, getPublicFacilities } from '../ApiService';
import type { LocalEvent, PublicFacility } from '../ApiService';
import { localDay } from '../domain';
import { Button, colors, Field, LoadingLabel, Note, Page } from './PivotUI';
import { displayTime, manualDistanceMetres } from './recordingModel';
import type { SavedActivity } from './recordingModel';
import type { Recorder } from './useRecorder';
import { RouteMap } from './RouteMap';
import type { Coordinate, LocalRoute } from './routeGeometry';
import { StravaShoeIcon } from './StravaIcons';

type Icon = typeof MapPin;
const monthName = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function TabSurface({ children }: { children: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets();
  return <ScrollView style={s.root} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
    contentContainerStyle={[s.content, { paddingTop: Math.max(top, 16) + 10, paddingBottom: Math.max(bottom, 16) + 108 }]}>
    {children}
  </ScrollView>;
}

function Title({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={s.title}>{children}</Text>;
}

function Section({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return <View style={{ gap: 10 }}><View style={s.heading}>
    <Text accessibilityRole="header" style={s.sectionTitle}>{title}</Text>
    {!!detail && <Text style={s.muted}>{detail}</Text>}
  </View>{children}</View>;
}

function Feature({ icon: Icon, title, detail, status, onPress }: { icon: Icon; title: string; detail: string; status?: string; onPress?: () => void }) {
  const body = <><View style={s.rowIcon}><Icon size={18} color={colors.ink} strokeWidth={2} /></View>
    <View style={s.copy}><Text style={s.rowTitle}>{title}</Text><Text style={s.muted}>{detail}</Text></View>
    {status && <Text style={s.status}>{status}</Text>}
    {onPress && <ChevronRight size={17} color={colors.muted} />}</>;
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={s.row}>{body}</Pressable>
    : <View style={s.row}>{body}</View>;
}

type Category = 'routes' | 'events' | 'facilities';
const categories = [
  { id: 'routes', label: 'Routes' },
  { id: 'events', label: 'Events' },
  { id: 'facilities', label: 'Facilities' },
] as const;
const facilityLabels: Record<string, string> = { park: 'Taman', sports_field: 'Lapangan olahraga', library: 'Perpustakaan' };
const eventDateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
const isSportEvent = (event: LocalEvent) => /^(sports?|olahraga)$/i.test(event.category.trim());
const facilityKindLabel = (type: string) => facilityLabels[type] ?? type.replace(/[_-]+/g, ' ');
const eventSummary = (event: LocalEvent) => [
  event.time ? eventDateFmt.format(new Date(event.time.start)) : '',
  event.location || (event.format === 'online' ? 'Online' : ''),
].filter(Boolean).join(' · ') || 'Sport event';
const facilitySummary = (facility: PublicFacility) => [
  facilityKindLabel(facility.type),
  facility.status === 'open' ? 'Terbuka' : 'Ditutup',
  facility.address,
].filter(Boolean).join(' · ');

function ExploreThumb({ uri, icon: Icon, facility }: { uri?: string; icon: Icon; facility?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (uri && !failed) {
    return <Image source={{ uri }} style={s.thumb} resizeMode="cover" onError={() => setFailed(true)} />;
  }
  return <View style={[s.thumb, facility ? s.thumbFacility : s.thumbEvent]}>
    <Icon size={20} color={colors.ink} strokeWidth={2} />
  </View>;
}

type ExploreItem =
  | { key: string; kind: 'events'; title: string; detail: string; image?: string; search: string; open: () => void }
  | { key: string; kind: 'facilities'; title: string; detail: string; image?: string; search: string; open: () => void };

export function ExploreScreen({ area, centre, route, token, select, openRoute, openEvent, openFacility, signInAgain, community, challenges }: {
  area: string; centre?: Coordinate; route?: LocalRoute; token?: string; select: (category: Category) => void;
  openRoute: (id: string) => void; openEvent?: (id: number) => void; openFacility?: (id: string) => void; signInAgain?: () => void;
  community: () => void; challenges: () => void;
}) {
  const [filter, setFilter] = useState<Category | 'all'>('all');
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [eventsState, setEventsState] = useState<{ items?: LocalEvent[]; loading: boolean; error?: ApiError }>({ loading: Boolean(token) });
  const [facilitiesState, setFacilitiesState] = useState<{ items?: PublicFacility[]; loading: boolean; error?: ApiError }>({ loading: Boolean(token) });

  useEffect(() => {
    if (!token) {
      setEventsState({ loading: false });
      setFacilitiesState({ loading: false });
      return;
    }
    let active = true;
    setEventsState(prev => ({ items: prev.items, loading: true }));
    setFacilitiesState(prev => ({ items: prev.items, loading: true }));
    void getLocalEvents(token)
      .then(items => { if (active) setEventsState({ items: items.filter(isSportEvent), loading: false }); })
      .catch(error => {
        if (active) setEventsState({ loading: false, error: error instanceof ApiError ? error : new ApiError(502, 'Acara belum bisa dimuat.') });
      });
    void getPublicFacilities(token)
      .then(({ items }) => { if (active) setFacilitiesState({ items, loading: false }); })
      .catch(error => {
        if (active) setFacilitiesState({ loading: false, error: error instanceof ApiError ? error : new ApiError(502, 'Fasilitas belum bisa dimuat.') });
      });
    return () => { active = false; };
  }, [token, attempt]);

  const match = query.trim().toLowerCase();
  const routes = (filter === 'all' || filter === 'routes')
    && (!match || `routes navigation ${route?.title ?? ''} ${route?.sport ?? ''}`.toLowerCase().includes(match));

  const catalog: ExploreItem[] = [
    ...(eventsState.items ?? []).map(event => ({
      key: `event:${event.id}`, kind: 'events' as const, title: event.title, detail: eventSummary(event), image: event.posterUrl,
      search: `${event.title} ${event.category} ${event.location}`.toLowerCase(),
      open: () => (openEvent ? openEvent(event.id) : select('events')),
    })),
    ...(facilitiesState.items ?? []).map(facility => ({
      key: `facility:${facility.id}`, kind: 'facilities' as const, title: facility.name, detail: facilitySummary(facility),
      search: `${facility.name} ${facility.address} ${facility.type} ${facilityKindLabel(facility.type)}`.toLowerCase(),
      open: () => (openFacility ? openFacility(facility.id) : select('facilities')),
    })),
  ].filter(item => (filter === 'all' || filter === item.kind) && (!match || item.search.includes(match)));

  const showCatalog = filter !== 'routes';
  const loadingCatalog = showCatalog && Boolean(token) && (
    (filter !== 'facilities' && eventsState.loading && !eventsState.items)
    || (filter !== 'events' && facilitiesState.loading && !facilitiesState.items)
  );
  const catalogErrors = showCatalog ? [
    filter !== 'facilities' ? eventsState.error : undefined,
    filter !== 'events' ? facilitiesState.error : undefined,
  ].filter((err): err is ApiError => Boolean(err)) : [];
  const authExpired = catalogErrors.some(err => err.status === 401);
  const noMatches = !routes && !catalog.length && !loadingCatalog && !catalogErrors.length && Boolean(token || filter === 'routes');

  return <TabSurface>
    <View style={s.heading}><Title>Explore</Title><View style={s.pill}><MapPin size={13} color={colors.ink} />
      <Text style={s.pillText} numberOfLines={1}>{area}</Text></View></View>
    <View style={s.search}><Search size={17} color={colors.muted} /><TextInput
      accessibilityLabel="Search routes, events, and facilities" value={query} onChangeText={setQuery} style={s.input}
      placeholder="Search routes, events, or tracks" placeholderTextColor={colors.muted} autoCorrect={false} returnKeyType="search" />
      {!!query && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} style={s.clear}>
        <X size={16} color={colors.ink} />
      </Pressable>}</View>
    <View accessibilityRole="tablist" accessibilityLabel="Explore categories" style={s.chips}>
      {([{ id: 'all', label: 'All' }, ...categories] as const).map(item => <Pressable key={item.id}
        accessibilityRole="tab" aria-selected={filter === item.id} accessibilityState={{ selected: filter === item.id }} onPress={() => setFilter(item.id)}
        style={[s.chip, filter === item.id && s.chipActive]}>
        <Text style={[s.pillText, filter === item.id && { color: colors.canvas }]}>{item.label}</Text>
      </Pressable>)}</View>
    {noMatches && <View style={s.empty}><Text style={s.rowTitle}>No matches found</Text>
      <Text style={s.muted}>Try a different keyword or reset your category filter.</Text>
      <Button secondary onPress={() => { setQuery(''); setFilter('all'); }}>Reset filters</Button></View>}
    {routes && <Section title={route ? 'Featured route' : 'Routes'} detail={route ? 'Private route' : 'From your activities'}>
      <View style={s.hero}>
        <View style={s.heroMap}><RouteMap fill onMapOnly centre={centre}
          publicArea={Boolean(centre && !route)} planned={route?.points} /></View>
        <Pressable accessibilityRole="button" accessibilityLabel={route ? `Open private route ${route.title}` : 'Routes & navigation'}
          onPress={route ? () => openRoute(route.id) : () => select('routes')} style={s.heroBody}>
          <View style={s.copy}><Text style={s.heroTitle}>{route?.title ?? 'Routes & navigation'}</Text>
            <Text style={s.muted}>{route ? `${route.sport} · ${(route.metres / 1000).toFixed(2)} km` : 'Save a route from a real GPS activity.'}</Text></View>
          <View style={s.arrow}><ChevronRight size={19} color={colors.ink} strokeWidth={2.4} /></View>
        </Pressable>
      </View>
    </Section>}
    {showCatalog && <Section title="Events & facilities" detail={catalog.length ? `${catalog.length} listed` : undefined}>
      {!token ? <View style={s.empty}>
        <Text style={s.muted}>Sign in to browse sport events and public facilities.</Text>
        {signInAgain && <Button secondary onPress={signInAgain}>Sign in</Button>}
      </View> : <>
        {loadingCatalog && <View style={s.loadingRow}>
          <LoadingLabel>{filter === 'events' ? 'Loading sport events…'
            : filter === 'facilities' ? 'Loading facilities…' : 'Loading sport events & facilities…'}</LoadingLabel>
        </View>}
        {!!catalog.length && <View>
          {catalog.map(item => <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={item.title} onPress={item.open} style={s.row}>
            <ExploreThumb uri={item.image} icon={item.kind === 'events' ? CalendarDays : MapPin} facility={item.kind === 'facilities'} />
            <View style={s.copy}><Text style={s.rowTitle} numberOfLines={2}>{item.title}</Text><Text style={s.muted} numberOfLines={2}>{item.detail}</Text></View>
            <ChevronRight size={17} color={colors.muted} />
          </Pressable>)}
        </View>}
        {!!catalogErrors.length && <View style={s.empty}>
          <Text accessibilityRole="alert" style={s.muted}>
            {authExpired ? 'Sesi AERIVA berakhir. Masuk kembali untuk melanjutkan.' : catalogErrors[0].message}
          </Text>
          <Button secondary onPress={authExpired && signInAgain ? signInAgain : () => setAttempt(n => n + 1)}>
            {authExpired ? 'Masuk kembali' : 'Coba lagi'}
          </Button>
        </View>}
      </>}
    </Section>}
    {filter === 'all' && !match && <Section title="Community">
      <View style={s.community}>
        <Pressable accessibilityRole="button" accessibilityLabel="Community" onPress={community} style={s.communityTile}>
          <Users size={20} color={colors.ink} /><Text style={s.rowTitle}>Community</Text><Text style={s.muted}>Approved followers</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Segments & challenges" onPress={challenges} style={s.communityTile}>
          <Trophy size={20} color={colors.muted} /><Text style={s.rowTitle}>Challenges</Text><Text style={s.muted}>Not available yet</Text>
        </Pressable>
      </View>
    </Section>}
  </TabSurface>;
}

function MonthCard({ history, day, goal, editGoal }: {
  history: readonly SavedActivity[]; day: string; goal: number | null; editGoal?: () => void;
}) {
  const month = day.slice(0, 7);
  const days = new Map<string, number>();
  for (const activity of history) {
    const date = localDay(activity.startedAt);
    if (date.startsWith(`${month}-`) && date <= day && activity.metres > 0) days.set(date, (days.get(date) ?? 0) + activity.metres);
  }
  const total = [...days.values()].reduce((sum, metres) => sum + metres, 0);
  const y = (metres: number) => 76 - metres / Math.max(goal ?? 0, total, 1_000) * 68;
  let cumulative = 0;
  const step = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, metres]) => {
    cumulative += metres;
    const x = 5 + (Number(date.slice(8)) - 1) / Math.max(1, Number(day.slice(8)) - 1) * 350;
    return `H${x.toFixed(1)}V${y(cumulative).toFixed(1)}`;
  }).join('');
  const line = `M5 76${step}H355`;
  const progress = goal ? `${Math.round(total / goal * 100)}% of goal` : 'Set goal';
  return <View style={h.progress}>
    <View style={s.heading}>
      <Text accessibilityRole="header" style={s.sectionTitle}>Monthly distance</Text>
      {editGoal ? <Pressable accessibilityRole="button" accessibilityLabel={goal ? `Edit monthly goal, ${progress}` : 'Set monthly goal'}
        hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }} onPress={editGoal} style={({ pressed }) => pressed && h.pressed}>
        <Text style={h.goalBadge}>{progress}</Text>
      </Pressable> : <Text style={h.goalBadge}>{goal ? progress : 'No goal set'}</Text>}
    </View>
    <View style={h.distance}>
      <Text style={h.distanceValue}>{(total / 1000).toFixed(2)}</Text><Text style={h.distanceUnit}>km</Text>
    </View>
    <Text style={h.subtle}>{goal ? `of ${goal / 1000} km goal` : 'Distance recorded this month'}</Text>
    <View style={h.chart}>
      <Svg width="100%" height={84} viewBox="0 0 360 84" preserveAspectRatio="none" accessible={false}>
        {!!total && <Path d={`${line}V76H5Z`} fill={colors.selected} />}
        {goal != null && <Line x1={5} y1={y(goal)} x2={355} y2={y(goal)} stroke={colors.controlBorder} strokeWidth={1} strokeDasharray="4 5" />}
        <Line x1={5} y1={76} x2={355} y2={76} stroke={colors.line} />
        <Path d={line} fill="none" stroke={colors.ink} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {!!total && <Circle cx={355} cy={y(total)} r={4} fill={colors.yellow} stroke={colors.ink} strokeWidth={1.5} />}
      </Svg>
      <View style={s.heading}><Text style={s.meta}>{dayName.format(new Date(`${month}-01`))}</Text>
        <Text style={s.meta}>{dayName.format(new Date(day))}</Text></View>
      <View style={h.legend}>
        <View style={h.legendItem}><View style={h.distanceKey} /><Text style={s.meta}>Cumulative distance</Text></View>
        {goal != null && <View style={h.legendItem}><Svg width={16} height={8} accessible={false}>
          <Line x1={0} y1={4} x2={16} y2={4} stroke={colors.controlBorder} strokeDasharray="3 2" />
        </Svg><Text style={s.meta}>Goal</Text></View>}
      </View>
    </View>
  </View>;
}

export function MonthlyGoalScreen({ recorder, back }: { recorder: Recorder; back: () => void }) {
  const [target, setTarget] = useState(() => recorder.monthlyGoal ? String(recorder.monthlyGoal / 1000) : '');
  const [error, setError] = useState('');
  const save = (metres: number | null) => {
    setError('');
    void recorder.saveMonthlyGoal(metres).then(ok => {
      if (ok) back();
      else setError('Could not save your distance goal.');
    });
  };
  return <Page title="Monthly distance goal" subtitle="A private distance target, renewed each calendar month." back={back}>
    <Field label="Distance goal (km)" value={target} onChangeText={setTarget} keyboardType="decimal-pad" maxLength={8} />
    {!!error && <Note error>{error}</Note>}
    <Button disabled={recorder.busy} onPress={() => {
      const metres = manualDistanceMetres(target);
      if (!metres) { setError('Enter a distance above zero and up to 1000 km.'); return; }
      save(metres);
    }}>Save monthly goal</Button>
    {recorder.monthlyGoal != null && <Button secondary disabled={recorder.busy} onPress={() => save(null)}>Remove monthly goal</Button>}
  </Page>;
}

export function ActivityScreen({ history, hasDraft, loading, monthlyGoal, editGoal, record, manual, devices, calendar, training, open, children }: {
  history: readonly SavedActivity[]; hasDraft?: boolean; loading: boolean; monthlyGoal: number | null; editGoal?: () => void;
  record: () => void; manual: () => void; devices: () => void;
  calendar: () => void; training: () => void; open: (id: string) => void; children?: ReactNode;
}) {
  const today = localDay();
  const actions = (withRecord = false) => {
    const buttons: [string, () => void][] = [['Log manually', manual], ['Devices & imports', devices]];
    if (withRecord) buttons.unshift([hasDraft ? 'Open saved draft' : 'Record activity', record]);
    return <View style={h.emptyActions}>{buttons.map(([label, action]) =>
      <Pressable key={label} accessibilityRole="button" onPress={action}
        style={({ pressed }) => [h.emptyPill, pressed && h.pressed]}><Text style={h.pillText}>{label}</Text></Pressable>)}</View>;
  };
  return <TabSurface>
    <View style={s.heading}><View style={h.topCopy}><Title>Activity</Title><Text style={h.subtle}>{monthName.format(new Date(today))}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Training calendar" onPress={calendar} style={({ pressed }) => [h.calendar, pressed && h.pressed]}>
        <Calendar size={15} color={colors.ink} /><Text style={h.pillText}>Calendar</Text>
      </Pressable></View>
    <MonthCard history={history} day={today} goal={monthlyGoal} editGoal={editGoal} />
    <View>
      <View style={h.historyHeader}><Text accessibilityRole="header" style={s.sectionTitle}>History</Text>
        {loading ? <LoadingLabel>Opening activity history…</LoadingLabel>
          : <Text style={h.subtle}>{`${history.length} ${history.length === 1 ? 'activity' : 'activities'}`}</Text>}
      </View>
      {!loading && !history.length && <View style={h.empty}><Text style={h.activityTitle}>No activities yet</Text>
        <Text style={h.subtle}>Record an activity, add a manual entry, or import from a device.</Text>
        {actions(true)}
      </View>}
      {history.map(activity => {
        const date = dayName.format(new Date(localDay(activity.startedAt)));
        const Icon = /cycling/i.test(activity.sport) ? Bike : StravaShoeIcon;
        const aqi = activity.routeAir?.aq;
        const tint = aqi == null ? colors.muted : aqi <= 50 ? colors.good : aqi <= 100 ? colors.amber : colors.danger;
        const distance = activity.metres > 0 ? (activity.metres / 1000).toFixed(2) : '—';
        const duration = displayTime(activity.activeMs);
        return <Pressable key={activity.id} accessibilityRole="button" accessibilityLabel={`View ${activity.title}`}
          accessibilityHint={`${date}. ${activity.metres > 0 ? `${distance} km` : 'No distance'}, ${duration}. ${aqi == null ? 'Session AQI unavailable.' : `Estimated average AQI ${aqi}.`}`}
          onPress={() => open(activity.id)} style={({ pressed }) => [h.activityRow, pressed && h.pressed]}>
          <View style={h.activityHeading}><View style={h.icon}><Icon size={18} color={colors.ink} /></View>
            <View style={h.titleGroup}><Text numberOfLines={1} style={h.activityTitle}>{activity.title}</Text>
              <View style={h.activityMeta}>
                <Text style={h.meta}>{date}</Text><Text style={h.meta}>·</Text><Lock size={11} color={colors.muted} /><Text style={h.meta}>Private</Text>
              </View>
            </View><ChevronRight size={17} color={colors.muted} /></View>
          <View style={h.metrics}>
            <HistoryMetric value={distance} unit={activity.metres > 0 ? 'km' : undefined} label="Distance" />
            <View style={h.metricDivider} />
            <HistoryMetric value={duration} label={activity.source === 'imported' ? 'Covered time' : 'Duration'} />
            <View style={h.metricDivider} />
            <HistoryMetric value={aqi == null ? '—' : String(aqi)} unit={aqi == null ? undefined : 'AQI'}
              label="Avg AQI" dot={aqi == null ? undefined : tint} />
          </View>
        </Pressable>;
      })}
    </View>
    <View>
      <Feature title="Training & performance" detail="Weekly goal, personal bests, and intervals" icon={Trophy} onPress={training} />
      {!!history.length && actions()}
    </View>
    {children}
  </TabSurface>;
}

function HistoryMetric({ value, unit, label, dot }: { value: string; unit?: string; label: string; dot?: string }) {
  return <View style={h.metric}>
    <View style={h.metricValueRow}>
      {dot && <View style={[h.aqiDot, { backgroundColor: dot }]} />}
      <Text style={[h.metricValue, value === '—' && h.subtle]}>{value}{unit && <Text style={s.meta}>{` ${unit}`}</Text>}</Text>
    </View>
    <Text style={s.meta}>{label}</Text>
  </View>;
}

function Stat({ value, label }: { value: string; label: string }) {
  return <View style={s.stat}><Text style={s.statValue}>{value}</Text><Text style={s.meta}>{label}</Text></View>;
}

export function ProfileScreen({ name, area, history, weather, privacy, notifications, imports, community, companion, live, activity, signOut, signIn, notice }: {
  name: string; area: string; history: readonly SavedActivity[]; weather: () => void; privacy: () => void;
  notifications: () => void; imports: () => void; community: () => void; companion: () => void; live: () => void;
  activity: () => void; signOut: () => void;
  signIn?: () => void; notice?: string;
}) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0] ?? '').join('').toUpperCase();
  const kilometres = history.reduce((sum, item) => sum + item.metres, 0) / 1000;
  return <TabSurface>
    <Title>Profile</Title>
    <View style={s.identity}><View aria-hidden style={s.avatar}><Text style={s.avatarText}>{initials}</Text></View>
      <View style={s.copy}><Text accessibilityRole="header" numberOfLines={1} style={s.identityName}>{name}</Text>
        <View style={s.locationMeta}><MapPin size={13} color={colors.muted} /><Text style={[s.meta, { flexShrink: 1 }]}>{area}</Text>
          <Text style={s.meta}>·</Text><Lock size={12} color={colors.muted} /><Text style={s.meta}>Private</Text></View>
      </View></View>
    <Pressable accessibilityRole="button" accessibilityLabel="View activity history" onPress={activity} style={s.profileStats}>
      <Stat value={String(history.length)} label="Activities" /><View style={s.divider} />
      <Stat value={`${kilometres.toFixed(1)} km`} label="Distance" /><View style={s.divider} />
      <Stat value="—" label="Avg AQI" /><ChevronRight size={17} color={colors.muted} />
    </Pressable>
    <Section title="Preferences"><View>
      <Feature icon={CloudSun} title="Weather & location" detail={`${area} · US AQI`} onPress={weather} />
      <Feature icon={Lock} title="Privacy & data" detail="Activities are private by default" onPress={privacy} />
      <Feature icon={Bell} title="Notifications" detail="Reminders and quiet hours" onPress={notifications} />
    </View></Section>
    <Section title="Devices & community"><View>
      <Feature icon={Watch} title="Devices & imports" detail="Sensors and activity files" onPress={imports} />
      <Feature icon={Smartphone} title="Sync" detail="Activity syncing across devices" status="Off" />
      <Feature icon={Users} title="Community" detail="Cards for approved followers" onPress={community} />
      <Feature icon={LocateFixed} title="Live location" detail="Off · Location is not shared" onPress={live} />
      <Feature icon={Monitor} title="Web companion" detail="Read-only · Account sync required" onPress={companion} />
    </View></Section>
    {signIn && <Button secondary onPress={signIn}>Sign in for online features</Button>}
    <Pressable accessibilityRole="button" onPress={signOut} style={s.signOut}>
      <LogOut size={16} color={colors.danger} /><Text style={[s.rowTitle, { color: colors.danger }]}>Sign out</Text>
    </Pressable>
    {!!notice && <Text accessibilityRole="alert">{notice}</Text>}
  </TabSurface>;
}

const surface = { backgroundColor: colors.canvas, borderWidth: 1, borderColor: 'rgba(17,17,17,0.07)', borderRadius: 20 };
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingHorizontal: 20, gap: 20 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 32, fontFamily: 'Inter_900Black', letterSpacing: -1, color: colors.ink },
  sectionTitle: { fontSize: 17, fontFamily: 'Inter_800ExtraBold', letterSpacing: -0.25, color: colors.ink },
  pill: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 5, maxWidth: '57%', minHeight: 38,
    borderRadius: 20, paddingHorizontal: 12, backgroundColor: colors.surface },
  pillText: { flexShrink: 1, color: colors.ink, fontSize: 12, fontFamily: 'Inter_700Bold' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 15, backgroundColor: colors.surface, paddingHorizontal: 13, minHeight: 48 },
  input: { flex: 1, minWidth: 0, minHeight: 48, color: colors.ink, fontSize: 16 },
  clear: { minWidth: 30, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 20, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.ink },
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  thumb: { width: 56, height: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
    backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(17,17,17,0.08)' },
  thumbEvent: { backgroundColor: colors.surface },
  thumbFacility: { backgroundColor: '#EAF2EA' },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { color: colors.ink, fontFamily: 'Inter_700Bold', fontSize: 14 },
  muted: { color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  meta: { color: colors.muted, fontFamily: 'Inter_600SemiBold', fontSize: 11, lineHeight: 15 },
  hero: { ...surface, overflow: 'hidden' },
  heroMap: { height: 142, overflow: 'hidden', backgroundColor: '#D6DFCF' },
  heroBody: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroTitle: { color: colors.ink, fontFamily: 'Inter_900Black', fontSize: 18, letterSpacing: -0.4 },
  arrow: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.yellow, alignItems: 'center', justifyContent: 'center' },
  community: { flexDirection: 'row', gap: 10 },
  communityTile: { ...surface, flex: 1, minHeight: 104, padding: 12, gap: 6 },
  empty: { ...surface, padding: 14, gap: 8 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  status: { color: colors.muted, fontFamily: 'Inter_700Bold', fontSize: 11, paddingVertical: 4, paddingHorizontal: 8,
    borderRadius: 20, backgroundColor: colors.surface },
  stat: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2 },
  statValue: { color: colors.ink, fontFamily: 'Inter_900Black', fontSize: 15, fontVariant: ['tabular-nums'] },
  identity: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  avatar: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.yellow },
  avatarText: { color: colors.ink, fontFamily: 'Inter_900Black', fontSize: 22 },
  identityName: { color: colors.ink, fontFamily: 'Inter_900Black', fontSize: 23 },
  locationMeta: { flexDirection: 'row', gap: 5, alignItems: 'center', flexWrap: 'wrap' },
  profileStats: { ...surface, flexDirection: 'row', minHeight: 74, alignItems: 'center', padding: 14, gap: 8 },
  divider: { height: 28, width: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  signOut: { borderRadius: 16, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48 },
});

const h = StyleSheet.create({
  topCopy: { flex: 1, gap: 2 },
  subtle: { color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 13, flexShrink: 1 },
  calendar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13,
    borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  pillText: { fontFamily: 'Inter_700Bold', fontSize: 13, color: colors.ink },
  progress: { ...surface, padding: 16, gap: 3, ...Platform.select({
    ios: { shadowColor: colors.ink, shadowOpacity: 0.04, shadowOffset: { width: 0, height: 1 }, shadowRadius: 6 },
    android: { elevation: 1 },
    default: { boxShadow: '0 1px 2px rgba(17,17,17,.04), 0 4px 12px rgba(17,17,17,.03)' },
  }) },
  goalBadge: { overflow: 'hidden', borderRadius: 16, paddingHorizontal: 9, paddingVertical: 4, backgroundColor: colors.selected,
    color: colors.amber, fontFamily: 'Inter_800ExtraBold', fontVariant: ['tabular-nums'], fontSize: 11 },
  distance: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 5, marginTop: 3 },
  distanceValue: { color: colors.ink, fontFamily: 'Inter_900Black', fontSize: 40, lineHeight: 44,
    letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  distanceUnit: { color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontSize: 16 },
  chart: { marginTop: 6 },
  legend: { marginTop: 8, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, rowGap: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  distanceKey: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.yellow, borderWidth: 1, borderColor: colors.ink },
  historyHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, paddingBottom: 10 },
  activityRow: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingVertical: 14, gap: 12 },
  activityHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1,
    borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  titleGroup: { flex: 1, minWidth: 0, gap: 2 },
  activityTitle: { fontFamily: 'Inter_800ExtraBold', fontSize: 15, letterSpacing: -0.2, color: colors.ink },
  activityMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  meta: { color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 12 },
  metrics: { flexDirection: 'row', alignItems: 'center', paddingLeft: 50 },
  metric: { flex: 1, gap: 2, minWidth: 0 },
  metricDivider: { height: 24, width: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginRight: 8, marginLeft: 4 },
  metricValueRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  metricValue: { color: colors.ink, flexShrink: 1, fontFamily: 'Inter_800ExtraBold', fontSize: 15,
    letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  aqiDot: { width: 6, height: 6, borderRadius: 3 },
  empty: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 16, gap: 8 },
  emptyActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
  emptyPill: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.72 },
});
