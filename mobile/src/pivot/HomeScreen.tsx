import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { Bike, ChevronDown, ChevronRight, Footprints, Lock, Mountain, Route } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LiveOutlookData, Point } from '../ApiService';
import type { PlannedActivity } from '../domain';
import { localClock, localDay } from '../domain';
import { colors } from './PivotUI';
import { RouteMap } from './RouteMap';
import type { LocalRoute } from './routeGeometry';
import type { Sport } from './recordingModel';
import { StravaBookmarkIcon, StravaShoeIcon } from './StravaIcons';
import { MapSearch } from './MapSearch';
import type { MapPlace } from './placeSearch';

type Controls = { locate: () => void; chooseArea: (place: MapPlace) => void; chooseSport: () => void; record: () => void; weather: () => void;
  plans: () => void; calendar: () => void; openRoute: (id: string) => void };

export function HomeScreen({ area, centre, position, sport, forecast, nextPlan, route, controls }: {
  area: string; centre?: Point; position?: Point; sport: Sport;
  forecast: { data?: LiveOutlookData; loading: boolean; error?: Error }; nextPlan?: PlannedActivity; route?: Omit<LocalRoute, 'points'>;
  controls: Controls;
}) {
  const insets = useSafeAreaInsets();
  const [cardHeight, setCardHeight] = useState(112);
  const [search, setSearch] = useState(false);
  useEffect(() => {
    if (!search) return;
    const handler = BackHandler.addEventListener('hardwareBackPress', () => { setSearch(false); return true; });
    return () => handler.remove();
  }, [search]);
  const top = Math.max(insets.top, 16) + 6;
  const bottom = Math.max(insets.bottom, 14) + 94;
  const controlsBottom = bottom + cardHeight + 12;
  const reading = forecast.data?.periods[0];
  const aqi = reading?.values.air;
  const temperature = reading?.values.heat;
  const SportIcon = /cycling/i.test(sport) ? Bike : sport === 'Brisk walking' ? Footprints
    : sport === 'Trail running' || sport === 'Hiking' ? Mountain : StravaShoeIcon;
  const status = forecast.loading ? 'Checking forecast…' : aqi == null ? 'Forecast unavailable'
    : forecast.error ? 'Last available forecast' : 'US AQI estimate';

  return <View style={s.root}>
    <RouteMap key={`${centre?.lat}:${centre?.lon}:${position ? 'device' : 'district'}`}
      fill controlsBottom={controlsBottom} centre={centre} position={position ?? centre}
      publicArea={Boolean(centre && !position)} autoLoadOnlineMap={Boolean(position)}
      showUserLocation={Boolean(position)} locate={controls.locate} />
    {!search && <View style={[s.topBar, { top }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Change sport: ${sport}`} onPress={controls.chooseSport} style={s.sport}>
        <SportIcon size={19} color={colors.ink} strokeWidth={2} /><ChevronDown size={13} color={colors.ink} strokeWidth={2} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Search locations. Current area: ${area}`} onPress={() => setSearch(true)} style={s.location}>
        <Text style={s.locationText} numberOfLines={1}>Search locations</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Open Plans" onPress={controls.plans} style={s.plans}>
        <StravaBookmarkIcon size={15} color={colors.ink} strokeWidth={2} /><Text style={s.planText}>Plan</Text>
      </Pressable>
    </View>}
    {!!nextPlan && <Pressable accessibilityRole="button" onPress={controls.calendar} style={[s.next, { top: top + 60 }]}>
      <View style={s.dot} /><Text style={[s.small, { flex: 1 }]} numberOfLines={1}>
        {`Next · ${nextPlan.title ?? nextPlan.activity} · ${localDay(nextPlan.start)} ${localClock(nextPlan.start)} WIB`}</Text>
      <ChevronRight size={14} color={colors.muted} />
    </Pressable>}
    <Pressable accessibilityRole="button" accessibilityLabel="Open air quality forecast" accessibilityHint={`${status}. ${area}.`}
      onPress={controls.weather} style={[s.aqiCard, { bottom: controlsBottom }]}>
      <View style={[s.aqiCircle, { borderColor: aqi == null ? colors.line : aqi <= 50 ? colors.good : '#D49B00' }]}>
        {forecast.loading && aqi == null
          ? <ActivityIndicator size="small" color={colors.ink} accessible={false} importantForAccessibility="no" />
          : <Text style={s.small}>{aqi ?? '—'}</Text>}
      </View>
      <View style={{ flexShrink: 1, gap: 1 }}>
        <Text accessibilityLiveRegion="polite" style={s.small} numberOfLines={1}>{status}</Text>
        <Text style={s.meta} numberOfLines={1}>{temperature != null ? `Feels like ${temperature}°C` : area}</Text>
      </View>
      <ChevronRight size={14} color={colors.muted} />
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={route ? `Open private route ${route.title}` : 'Prepare to record'}
      onLayout={event => setCardHeight(event.nativeEvent.layout.height)}
      onPress={route ? () => controls.openRoute(route.id) : controls.record} style={[s.routeCard, { bottom }]}>
      <View style={s.routeHeader}>
        <View style={s.routeThumb}><Route size={21} color={colors.amber} /></View>
        <View style={{ flex: 1, minWidth: 0 }}><Text style={s.routeTitle} numberOfLines={1}>{route?.title ?? 'Open route'}</Text>
          <Text style={s.meta} numberOfLines={1}>{route?.sport ?? sport}</Text></View>
        <View style={s.routeArrow}><ChevronRight size={18} color={colors.ink} strokeWidth={2.5} /></View>
      </View>
      <View style={s.rule} />
      <View style={s.metrics}>
        <View style={s.metric}><Text style={s.metricValue}>{route && route.metres > 0 ? `${(route.metres / 1000).toFixed(2)} km` : '—'}</Text>
          <Text style={s.meta}>Distance</Text></View>
        <View style={s.separator} />
        <View style={s.metric}><Text style={s.metricValue} numberOfLines={1}>{route ? 'Saved' : 'No route set'}</Text>
          <Text style={s.meta}>Route</Text></View>
        <View style={s.separator} />
        <View style={s.metric}><View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
          <Lock size={12} color={colors.muted} /><Text style={s.metricValue}>Private</Text></View>
          <Text style={s.meta}>Visibility</Text></View>
      </View>
    </Pressable>
    {search && <MapSearch area={area} top={top} select={controls.chooseArea} close={() => setSearch(false)} />}
  </View>;
}

const floating = {
  backgroundColor: colors.translucent, borderWidth: 1, borderColor: 'rgba(17,17,17,0.06)',
  shadowColor: colors.ink, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 3,
};
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#D6DFCF' },
  topBar: { ...floating, position: 'absolute', left: 16, right: 16, borderRadius: 26, padding: 4, flexDirection: 'row', alignItems: 'stretch' },
  sport: { minHeight: 44, borderRadius: 22, marginRight: 5, paddingHorizontal: 10, flexDirection: 'row',
    alignItems: 'center', gap: 6, backgroundColor: colors.selected },
  location: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center', paddingHorizontal: 10,
    borderLeftColor: colors.line, borderLeftWidth: StyleSheet.hairlineWidth },
  locationText: { fontSize: 14, color: colors.muted, fontFamily: 'Inter_600SemiBold' },
  plans: { minHeight: 44, borderRadius: 22, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.surface },
  planText: { fontSize: 13, color: colors.ink, fontFamily: 'Inter_800ExtraBold' },
  next: { ...floating, position: 'absolute', left: 16, right: 16, minHeight: 36, borderRadius: 18, paddingHorizontal: 12,
    flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#D49B00' },
  aqiCard: { ...floating, position: 'absolute', left: 16, maxWidth: '72%', minHeight: 44, borderRadius: 22, paddingLeft: 7, paddingRight: 11,
    flexDirection: 'row', alignItems: 'center', gap: 8 },
  aqiCircle: { width: 30, height: 30, borderRadius: 15, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  small: { color: colors.ink, fontFamily: 'Inter_700Bold', fontSize: 12, lineHeight: 14, fontVariant: ['tabular-nums'] },
  meta: { color: colors.muted, fontFamily: 'Inter_600SemiBold', fontSize: 11, lineHeight: 14 },
  routeCard: { ...floating, position: 'absolute', left: 16, right: 16, borderRadius: 22, padding: 12, gap: 10 },
  routeHeader: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  routeThumb: { width: 42, height: 42, borderRadius: 10, backgroundColor: colors.warm, alignItems: 'center', justifyContent: 'center' },
  routeTitle: { flexShrink: 1, fontSize: 17, lineHeight: 22, color: colors.ink, fontFamily: 'Inter_900Black', letterSpacing: -0.35 },
  routeArrow: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.yellow, alignItems: 'center', justifyContent: 'center' },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  metrics: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metric: { flex: 1, minWidth: 0, gap: 2 },
  metricValue: { fontSize: 13, color: colors.ink, fontFamily: 'Inter_800ExtraBold' },
  separator: { width: StyleSheet.hairlineWidth, height: 22, backgroundColor: colors.line },
});
