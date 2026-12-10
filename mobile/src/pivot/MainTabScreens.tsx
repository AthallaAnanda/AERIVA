import { useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Bell, Bike, Calendar, CalendarDays, ChevronRight, CloudSun, Lock, LogOut, MapPin, Search, Smartphone, Trophy, Users, Watch, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { localDay } from '../domain';
import { Button, colors } from './PivotUI';
import { displayTime } from './recordingModel';
import type { SavedActivity } from './recordingModel';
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
  { id: 'routes', title: 'Routes & navigation', label: 'Routes', description: 'Saved routes · Offline route guidance' },
  { id: 'events', title: 'Races & events', label: 'Events', description: 'LocalLoop · Public events', icon: CalendarDays },
  { id: 'facilities', title: 'Public facilities', label: 'Facilities', description: 'CourtSlot · Locations and slots', icon: MapPin },
] as const;

export function ExploreScreen({ area, centre, route, select, openRoute, community }: {
  area: string; centre?: Coordinate; route?: LocalRoute; select: (category: Category) => void;
  openRoute: (id: string) => void; community: () => void;
}) {
  const [filter, setFilter] = useState<Category | 'all'>('all');
  const [query, setQuery] = useState('');
  const match = query.trim().toLowerCase();
  const matches = categories.filter(item => (filter === 'all' || filter === item.id) &&
    `${item.title} ${item.description} ${item.id === 'routes' ? route?.title ?? '' : ''}`.toLowerCase().includes(match));
  const routes = matches.some(item => item.id === 'routes');
  const other = matches.filter(item => item.id !== 'routes');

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
        accessibilityRole="tab" accessibilityState={{ selected: filter === item.id }} onPress={() => setFilter(item.id)}
        style={[s.chip, filter === item.id && s.chipActive]}>
        <Text style={[s.pillText, filter === item.id && { color: colors.canvas }]}>{item.label}</Text>
      </Pressable>)}</View>
    {!matches.length && <View style={s.empty}><Text style={s.rowTitle}>No matches found</Text>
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
    {!!other.length && <Section title="Events & facilities">
      <View>{other.map(item => <Feature key={item.id} icon={item.icon} title={item.title} detail={item.description} onPress={() => select(item.id)} />)}</View>
    </Section>}
    {filter === 'all' && !match && <Section title="Community">
      <View style={s.community}>
        <Pressable accessibilityRole="button" accessibilityLabel="Community" onPress={community} style={s.communityTile}>
          <Users size={20} color={colors.ink} /><Text style={s.rowTitle}>Community</Text><Text style={s.muted}>Approved followers</Text>
        </Pressable>
        <View style={s.communityTile}><Trophy size={20} color={colors.muted} /><Text style={s.rowTitle}>Challenges</Text><Text style={s.muted}>Not available yet</Text></View>
      </View>
    </Section>}
  </TabSurface>;
}

function MonthCard({ history, day }: { history: readonly SavedActivity[]; day: string }) {
  const month = day.slice(0, 7);
  const days = new Map<string, number>();
  for (const activity of history) {
    const date = localDay(activity.startedAt);
    if (date.startsWith(`${month}-`) && date <= day && activity.metres > 0) days.set(date, (days.get(date) ?? 0) + activity.metres);
  }
  const total = [...days.values()].reduce((sum, metres) => sum + metres, 0);
  let cumulative = 0;
  const step = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, metres]) => {
    cumulative += metres;
    const x = 5 + (Number(date.slice(8)) - 1) / Math.max(1, Number(day.slice(8)) - 1) * 350;
    return `H${x.toFixed(1)}V${(76 - cumulative / Math.max(total, 1000) * 68).toFixed(1)}`;
  }).join('');
  const line = `M5 76${step}H355`;
  return <View style={s.progress}>
    <View style={s.heading}><Text accessibilityRole="header" style={s.sectionTitle}>Monthly distance</Text>
      <Text style={s.status}>This month</Text></View>
    <Text style={s.distance}>{(total / 1000).toFixed(2)} <Text style={s.meta}>km</Text></Text>
    <Svg width="100%" height={84} viewBox="0 0 360 84" preserveAspectRatio="none" accessible={false}>
      {!!total && <Path d={`${line}V76H5Z`} fill={colors.selected} />}
      <Line x1={5} y1={76} x2={355} y2={76} stroke={colors.line} />
      <Path d={line} fill="none" stroke={colors.ink} strokeWidth={2} strokeLinejoin="round" />
      {!!total && <Circle cx={355} cy={76 - total / Math.max(total, 1000) * 68} r={4} fill={colors.yellow} stroke={colors.ink} />}
    </Svg>
    <View style={s.heading}><Text style={s.meta}>{dayName.format(new Date(`${month}-01`))}</Text>
      <Text style={s.meta}>{dayName.format(new Date(day))}</Text></View>
  </View>;
}

export function ActivityScreen({ history, hasDraft, record, manual, importFile, calendar, training, open, children }: {
  history: readonly SavedActivity[]; hasDraft?: boolean; record: () => void; manual: () => void; importFile: () => void;
  calendar: () => void; training: () => void; open: (id: string) => void; children?: ReactNode;
}) {
  const today = localDay();
  return <TabSurface>
    <View style={s.heading}><View style={s.copy}><Title>Activity</Title><Text style={s.muted}>{monthName.format(new Date(today))}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Training calendar" onPress={calendar} style={s.pill}>
        <Calendar size={15} color={colors.ink} /><Text style={s.pillText}>Calendar</Text>
      </Pressable></View>
    <MonthCard history={history} day={today} />
    <Section title="History" detail={`${history.length} ${history.length === 1 ? 'activity' : 'activities'}`}>
      {!history.length && <View style={s.empty}><Text style={s.rowTitle}>No activities yet</Text>
        <Text style={s.muted}>Record an activity, add a manual entry, or import from a device.</Text>
        <Pressable accessibilityRole="button" onPress={record} style={s.pill}>
          <Text style={s.pillText}>{hasDraft ? 'Open saved draft' : 'Record activity'}</Text></Pressable>
      </View>}
      {history.map(activity => {
        const date = dayName.format(new Date(localDay(activity.startedAt)));
        const Icon = /cycling/i.test(activity.sport) ? Bike : StravaShoeIcon;
        return <Pressable key={activity.id} accessibilityRole="button" accessibilityLabel={`View ${activity.title}`}
          onPress={() => open(activity.id)} style={s.historyItem}>
          <View style={s.heading}><View style={s.rowIcon}><Icon size={18} color={colors.ink} /></View>
            <View style={s.copy}><Text numberOfLines={1} style={s.rowTitle}>{activity.title}</Text>
              <Text style={s.meta}>{date} · Private</Text></View><ChevronRight size={17} color={colors.muted} /></View>
          <View style={s.historyMetrics}>
            <Stat value={activity.metres ? `${(activity.metres / 1000).toFixed(2)} km` : '—'} label="Distance" />
            <Stat value={displayTime(activity.activeMs)} label="Duration" />
            <Stat value={activity.forecast?.aq == null ? '—' : String(activity.forecast.aq)} label="Start AQI forecast" />
          </View>
        </Pressable>;
      })}
    </Section>
    <View>
      <Feature title="Training & performance" detail="Weekly goal, personal bests, and intervals" icon={Trophy} onPress={training} />
      <Feature title="Log a manual activity" detail="Add an activity without GPS" icon={CalendarDays} onPress={manual} />
      <Feature title="Import activity file" detail="GPX, TCX or FIT · Private" icon={Watch} onPress={importFile} />
    </View>
    {children}
  </TabSurface>;
}

function Stat({ value, label }: { value: string; label: string }) {
  return <View style={s.stat}><Text style={s.statValue}>{value}</Text><Text style={s.meta}>{label}</Text></View>;
}

export function ProfileScreen({ name, area, history, weather, privacy, notifications, imports, community, activity, signOut, signIn, notice }: {
  name: string; area: string; history: readonly SavedActivity[]; weather: () => void; privacy: () => void;
  notifications: () => void; imports: () => void; community: () => void; activity: () => void; signOut: () => void;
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
  progress: { ...surface, gap: 8, padding: 14 },
  status: { color: colors.muted, fontFamily: 'Inter_700Bold', fontSize: 11, paddingVertical: 4, paddingHorizontal: 8,
    borderRadius: 20, backgroundColor: colors.surface },
  distance: { color: colors.ink, fontSize: 36, fontFamily: 'Inter_900Black', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  historyItem: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line, gap: 10, paddingVertical: 12 },
  historyMetrics: { paddingLeft: 46, flexDirection: 'row', gap: 6 },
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
