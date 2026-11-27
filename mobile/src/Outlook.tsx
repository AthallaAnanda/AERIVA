import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, CloudRain, Droplets, MapPin, Sun, Wind } from 'lucide-react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getNetworkStateAsync } from 'expo-network';
import { getOutlook, time } from './ApiService';
import type { Hour, Outlook } from './ApiService';
import { localDay, localClock, factors } from './domain';
import type { City, ProfileData } from './domain';
import type { Update } from './local';
import type { ForecastView } from './ForecastDetails';
import { Message, Row, Section } from './Controls';
import { levelLabels, recommendations, scoreFor } from './planning';
import { Action, Brand, color, Landscape, Page, Title, ui } from './ui';

export function useOutlook(city: City = 'Bandung') {
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<{ data?: Outlook; error?: true; stale?: true }>({});

  useEffect(() => {
    let active = true;
    const key = `aeriva:outlook:${city}`;
    setResult({});
    async function refresh() {
      try {
        const network = await getNetworkStateAsync().catch(() => null);
        if (network?.isConnected === false || network?.isInternetReachable === false) throw new Error('offline');
        const data = await getOutlook(city);
        if (active) {
          setResult({ data });
          void AsyncStorage.setItem(key, JSON.stringify(data)).catch(() => undefined);
        }
      } catch {
        try {
          const cached = await AsyncStorage.getItem(key);
          if (active) setResult(cached ? { data: JSON.parse(cached) as Outlook, stale: true } : { error: true });
        } catch { if (active) setResult({ error: true }); }
      }
    }
    void refresh();
    return () => { active = false; };
  }, [city, request]);

  return { ...(result.data && result.data.city !== city ? {} : result), retry: () => { setResult({}); setRequest(n => n + 1); } };
}

type Result = ReturnType<typeof useOutlook>;

function ForecastState({ result }: { result: Result }) {
  if (result.error || result.data) {
    return (
      <View style={ui.card}>
        <Text style={ui.heading}>{result.error ? 'Prakiraan belum bisa dimuat' : 'Belum ada prakiraan'}</Text>
        <Text style={ui.body}>Coba muat ulang untuk melihat prakiraan per jam.</Text>
        <Action label="Muat ulang" onPress={result.retry} secondary />
      </View>
    );
  }
  return (
    <View style={[ui.card, ui.row]} accessibilityLiveRegion="polite">
      <ActivityIndicator color={color.accent} />
      <Text style={ui.body}>Memuat prakiraan…</Text>
    </View>
  );
}

const windowLabel = (start: string, end: string) => `${localClock(Date.parse(start))}–${localClock(Date.parse(end))} WIB`;
export function Today({ result, profile, openPlan, editLocation, explore }: {
  result: Result; profile: ProfileData; openPlan: () => void; editLocation: () => void; explore: (view: ForecastView, at?: number) => void;
}) {
  const forecast = result.data?.hours ?? [];
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const days = [...new Set(forecast.map(hour => localDay(hour.at)))];
  const day = selectedDay && days.includes(selectedDay) ? selectedDay : days[0];
  const reading = forecast.find(hour => localDay(hour.at) === day);
  const plan = result.data && !result.stale ? recommendations(result.data, profile).recommended : undefined;
  const city = profile.preferences!.city;
  const nextPlan = (profile.plans ?? []).filter(item => item.end > Date.now()).sort((a, b) => a.start - b.start)[0];
  const metrics = reading ? [
    { label: 'Air quality', value: String(reading.aqi), unit: 'US AQI', tint: '#3AE9E7', icon: Wind, view: 'indicator' as const },
    { label: 'Temperature', value: String(reading.temperature), unit: '\u00b0C', tint: '#FF8A3D', icon: Sun, view: 'indicator' as const },
    { label: 'UV index', value: String(reading.uv), unit: '', tint: '#C9BCF4', icon: Sun, view: 'indicator' as const },
    { label: 'Rain chance', value: String(reading.rain), unit: '%', tint: '#52B4F9', icon: CloudRain, view: 'rain' as const },
  ] : [];
  return <Page top backgroundColor={color.bg} contentStyle={s.home}>
    <View style={ui.between}>
      <Text accessibilityRole="header" style={ui.title}>Daily outlook</Text>
      <View style={s.avatar}><Text style={ui.heading}>{profile.name.slice(0, 1).toUpperCase()}</Text></View>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={`Ubah lokasi: ${city}`} onPress={editLocation} style={ui.row}>
      <MapPin size={16} color={color.muted} /><Text style={ui.body}>{city}</Text><ChevronRight size={16} color={color.muted} />
    </Pressable>
    <Text style={ui.small}>Data contoh lokal - bukan prakiraan langsung</Text>
    {!reading ? <ForecastState result={result} /> : <>
      {result.stale && <View style={ui.card}><Message>Data tersimpan mungkin sudah berubah.</Message><Action label="Muat ulang" onPress={result.retry} secondary /></View>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
        {days.map(item => {
          const hour = forecast.find(entry => localDay(entry.at) === item)!;
          const active = item === day;
          return <Pressable key={item} onPress={() => setSelectedDay(item)} accessibilityRole="button" accessibilityState={{ selected: active }} style={s.dateItem}>
            <Text style={ui.small}>{new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'Asia/Jakarta' }).format(hour.at)}</Text>
            <View style={[s.dateCircle, active && { backgroundColor: color.accent }]}><Text style={[s.dateNumber, active && { color: color.bg }]}>{new Intl.DateTimeFormat('en', { day: 'numeric', timeZone: 'Asia/Jakarta' }).format(hour.at)}</Text></View>
          </Pressable>;
        })}
      </ScrollView>
      <View style={ui.between}><Text style={ui.heading}>Next activity</Text><Pressable onPress={openPlan} accessibilityRole="button" style={s.planButton}><Text style={{ color: color.bg, fontWeight: '700' }}>Plan activity</Text></Pressable></View>
      <Pressable onPress={openPlan} accessibilityRole="button" style={[ui.card, ui.between]}>
        <View style={ui.grow}><Text style={ui.heading}>{nextPlan ? nextPlan.activity : 'Belum ada rencana'}</Text><Text style={ui.body}>{nextPlan ? `${localDay(nextPlan.start)} ${localClock(nextPlan.start)} - ${localClock(nextPlan.end)} WIB` : 'Pilih waktu untuk aktivitas berikutnya'}</Text></View><ChevronRight color={color.muted} size={20} />
      </Pressable>
      <View style={s.metricGrid}>{metrics.map(metric => <Pressable key={metric.label} accessibilityRole="button" onPress={() => explore(metric.view, reading.at)} style={s.metricCard}>
        <View style={ui.between}><metric.icon size={20} color={metric.tint} /><ChevronRight size={16} color={color.muted} /></View>
        <Text style={ui.body}>{metric.label}</Text>
        <Text style={[s.metricValue, { color: metric.tint }]}>{metric.value}<Text style={ui.small}> {metric.unit}</Text></Text>
        <Text style={ui.small}>Contoh - {time(reading.hour)} WIB</Text>
      </Pressable>)}</View>
      <Section title="Rain & commute"><Row title="Lihat hujan dan perjalanan" description="Prakiraan per jam" onPress={() => explore('rain', reading.at)} /></Section>
      <Section title="More about your outlook">
        <Row title="Lihat skor aktivitas" onPress={() => explore('score', reading.at)} />
        <Row title="Siapkan perlengkapan" onPress={() => explore('gear', reading.at)} />
        <Row title="Lihat prakiraan 48 jam" onPress={() => explore('forecast', reading.at)} />
      </Section>
    </>}
  </Page>;
}

function PlanArtwork() {
  return (
    <View style={s.featureArt} pointerEvents="none" aria-hidden>
      <Svg width="100%" height="100%" viewBox="0 0 110 100">
        <Path d="M0 92c19-11 28-11 44-5s30 6 66-13v26H0z" fill={color.peach} />
        <Circle cx="55" cy="49" r="31" fill={color.white} />
        <Path d="M55 18a31 31 0 0 1 26 48L55 49Z" fill="#F69A52" />
        <Path d="M55 32v17l13 8" stroke={color.ink} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <Circle cx="55" cy="49" r="2.5" fill={color.ink} />
        <Path d="M13 57v12m-6-6h12m77-39v12m-6-6h12" stroke={color.accent} strokeWidth="2" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

function HourTile({ hour, active, onPress }: { hour: Hour; active: boolean; onPress: () => void }) {
  const Icon = hour.sunny ? Sun : CloudRain;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`Pukul ${time(hour.hour)}, ${hour.temperature} derajat, peluang hujan ${hour.rain} persen`}
      onPress={onPress}
      style={({ pressed }) => [s.hour, active && s.hourActive, pressed && { opacity: 0.8 }]}
    >
      <Text style={[ui.small, active && s.hourSelected]}>{time(hour.hour)}</Text>
      <Icon size={19} color={color.accent} />
      <Text style={[s.hourValue, active && s.hourSelected]}>{hour.temperature}°</Text>
    </Pressable>
  );
}

export function Plan({ result, profile, update, onSaved, openGear }: { result: Result; profile: ProfileData; update: Update; onSaved: () => void; openGear: (at?: number) => void }) {
  const forecast = result.data?.hours ?? [];
  const activity = profile.preferences!.activity;
  const recommendation = result.data && !result.stale ? recommendations(result.data, profile) : null;
  const plan = recommendation?.recommended;
  return (
    <Page backgroundColor={color.white}>
      <Title title="Waktu terbaik" description={`Aktivitas pilihan: ${activity.toLowerCase()}.`} />
      {!forecast.length ? <ForecastState result={result} /> : plan ? <>
        <View style={s.feature}>
          <PlanArtwork />
          <View style={s.featureCopy}>
            <Text style={ui.label}>Waktu yang disarankan</Text>
            <Text style={s.planTime}>{windowLabel(plan.start, plan.end)}</Text>
            <Text style={ui.small}>{localDay(Date.parse(plan.start))} · {plan.score}/100 · {levelLabels[plan.level]}</Text>
          </View>
        </View>
        <Action label="Simpan rencana" onPress={() => {
          const start = Date.parse(plan.start), end = Date.parse(plan.end);
          update(current => ({ plans: [...(current.plans ?? []), { id: String(Date.now()), activity: current.preferences!.activity, city: current.preferences!.city, start, end }] }));
          onSaved();
        }} />
        <View style={s.section}>
          <Text accessibilityRole="header" style={ui.heading}>Kenapa waktu ini?</Text>
          <View style={[ui.card, ui.group]}>
            {recommendation?.reasons?.map(reason => <Message key={reason}>{reason}</Message>)}
            {recommendation?.alternative && <Message>Alternatif: {windowLabel(recommendation.alternative.start, recommendation.alternative.end)} · {levelLabels[recommendation.alternative.level]}.</Message>}
          </View>
        </View>
        <View style={s.section}>
          <Text accessibilityRole="header" style={ui.heading}>Sebelum berangkat</Text>
          <View style={[ui.group, s.tip]}>
            <Text style={ui.body}>Periksa kembali prakiraan menjelang berangkat. Rekomendasi ini bukan jaminan keselamatan.</Text>
            <Action label="Lihat perlengkapan" onPress={() => openGear(Date.parse(plan.start))} secondary />
          </View>
        </View>
      </> : <View style={ui.card}>
        <Text style={ui.heading}>Waktu terbaik belum bisa ditentukan</Text>
        <Text style={ui.body}>{result.stale ? 'Muat ulang untuk membandingkan prakiraan terbaru.' : 'Diperlukan minimal dua periode lengkap dalam rentang aktivitas.'}</Text>
        <Action label="Muat ulang" onPress={result.retry} secondary />
      </View>}
    </Page>
  );
}

const s = StyleSheet.create({
  home: { gap: 18, paddingTop: 20 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: color.pale, alignItems: 'center', justifyContent: 'center' },
  dateItem: { alignItems: 'center', gap: 8, minWidth: 42 },
  dateCircle: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  dateNumber: { color: color.ink, fontWeight: '700', fontSize: 16 },
  planButton: { backgroundColor: color.accent, borderRadius: 22, paddingHorizontal: 16, minHeight: 42, justifyContent: 'center' },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricCard: { width: '48%', flexGrow: 1, minHeight: 152, borderRadius: 16, backgroundColor: color.peach, padding: 16, gap: 10 },
  metricValue: { fontSize: 32, fontWeight: '700', letterSpacing: -1 },
  header: { gap: 6 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: 8 },
  subtitle: { color: color.muted, fontSize: 14 },
  weather: { borderRadius: 22, backgroundColor: color.peach, overflow: 'hidden' },
  weatherMain: { flexDirection: 'row', gap: 6, padding: 16 },
  weatherCopy: { flex: 1, gap: 2 },
  weatherArt: { width: '43%', minHeight: 92, justifyContent: 'center', alignItems: 'center' },
  entryTitle: { color: color.ink, fontSize: 17, fontWeight: '600' },
  forecastLabel: { ...ui.small, fontVariant: ['tabular-nums'] },
  temperature: { color: color.ink, fontSize: 48, letterSpacing: -1.8, fontWeight: '700', fontVariant: ['tabular-nums'] },
  planTime: { color: color.ink, fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  weatherDetails: { ...ui.between, paddingHorizontal: 16, paddingVertical: 10, borderTopColor: color.line, borderTopWidth: StyleSheet.hairlineWidth, flexWrap: 'wrap' },
  feature: { flexDirection: 'row', backgroundColor: color.lilac, borderRadius: 20, overflow: 'hidden', ...Platform.select({ web: { touchAction: 'manipulation', userSelect: 'none' } }) },
  featureArt: { width: '30%', maxWidth: 120, minHeight: 100, alignSelf: 'center', paddingStart: 8 },
  featureCopy: { flex: 1, padding: 14, gap: 4 },
  featureLink: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 5 },
  featureLinkText: { fontSize: 14, color: color.accent, fontWeight: '700' },
  section: { gap: 10 },
  hourGroup: { borderRadius: 16, backgroundColor: color.bg, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  hour: { minWidth: 58, minHeight: 72, paddingVertical: 8, paddingHorizontal: 6, alignItems: 'center', gap: 4, borderRadius: 10, ...Platform.select({ web: { touchAction: 'manipulation', userSelect: 'none' } }) },
  hourActive: { backgroundColor: color.pale },
  hourValue: { color: color.ink, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  hourSelected: { color: color.accent, fontWeight: '700' },
  metric: { paddingHorizontal: 12, paddingVertical: 11, minHeight: 46, flexWrap: 'wrap' },
  tip: { padding: 16, backgroundColor: color.mint },
});
