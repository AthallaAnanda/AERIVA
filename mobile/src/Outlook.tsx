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
  const [selected, setSelected] = useState<number | null>(null);
  const reading = forecast.find(item => item.at === selected) ?? forecast[0];
  const plan = result.data && !result.stale ? recommendations(result.data, profile).recommended : undefined;
  const score = reading && scoreFor(reading, profile);
  const attention = score && score.status !== 'insufficient_data' ? score.primary.map(key => factors[key].toLowerCase()) : [];
  const formattedDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' });
  const city = profile.preferences!.city;

  return (
    <Page top backgroundColor={color.white} contentStyle={s.home}>
      <View style={s.header}>
        <View style={ui.between}>
          <Brand />
          <Pressable accessibilityRole="button" accessibilityLabel={`Ubah lokasi: ${city}`} onPress={editLocation} style={({ pressed }) => [s.location, pressed && { opacity: 0.7 }]}>
            <MapPin size={14} color={color.accent} />
            <Text style={s.subtitle}>{city}</Text>
            <ChevronRight size={14} color={color.accent} />
          </Pressable>
        </View>
        <Text accessibilityRole="header" style={ui.title}>Hari ini</Text>
        <Text style={ui.body}>Halo, {profile.name}. {formattedDate.format(Date.now())}.</Text>
      </View>
      {!reading ? <ForecastState result={result} /> : <>
        {result.stale && <View style={[ui.card, { backgroundColor: color.pale }]}>
          <Message>Data tersimpan · {localDay(result.data!.updatedAt)} {localClock(result.data!.updatedAt)} WIB. Prakiraan ini mungkin sudah berubah.</Message>
          <Action label="Muat ulang" onPress={result.retry} secondary />
        </View>}
        <View style={s.weather}>
          <View style={s.weatherMain}>
            <View style={s.weatherCopy}>
              <Text style={s.forecastLabel}>Prakiraan {time(reading.hour)} WIB</Text>
              <Text style={s.temperature}>{reading.temperature}°</Text>
              <Text style={s.entryTitle}>{reading.sunny ? 'Cerah berawan' : 'Berawan'}</Text>
            </View>
            <View style={s.weatherArt} pointerEvents="none" aria-hidden>
              {reading.sunny ? <Landscape /> : <CloudRain size={54} color={color.accent} strokeWidth={1.5} />}
            </View>
          </View>
          <View style={s.weatherDetails}>
            <View style={ui.row}>
              <Droplets size={15} color={color.muted} />
              <Text style={ui.small}>Peluang hujan {reading.rain}%</Text>
            </View>
            <Text style={ui.small}>UV {reading.uv}</Text>
          </View>
        </View>

        {!result.stale && <View style={s.section}>
          <Text accessibilityRole="header" style={ui.heading}>Rencanakan aktivitas</Text>
          <Pressable accessibilityRole="button" onPress={openPlan} style={({ pressed }) => [
            s.feature, pressed && { opacity: 0.82 },
          ]}>
            <PlanArtwork />
            <View style={s.featureCopy}>
              <Text style={ui.label}>Waktu yang disarankan</Text>
              <Text style={s.planTime}>{plan ? windowLabel(plan.start, plan.end) : 'Belum tersedia'}</Text>
              <Text style={ui.small}>{plan ? `${localDay(Date.parse(plan.start))} · berdasarkan kondisi lingkungan` : 'Lihat alasan dan data yang tersedia.'}</Text>
              <View style={s.featureLink}>
                <Text style={s.featureLinkText}>Lihat rencana</Text>
                <ChevronRight size={14} color={color.accent} aria-hidden />
              </View>
            </View>
          </Pressable>
        </View>}
        <Section title="Insight untukmu">
          <View style={[ui.card, { backgroundColor: color.mint }]}>
            <Text style={ui.heading}>{profile.preferences!.activity}</Text>
            <Message>{result.stale ? 'Insight berdasarkan data tersimpan.' : attention.length ? `Pada jam terpilih, perhatikan ${attention.join(' dan ')}.` : 'Tidak ada faktor utama yang menonjol pada jam terpilih.'}</Message>
            <Text style={ui.small}>{profile.preferences!.sensitivity.length || profile.adapt ? 'Skor mempertimbangkan preferensi yang kamu aktifkan.' : 'Belum ada sensitivitas khusus. Insight menggunakan aktivitas pilihanmu.'}</Text>
          </View>
          <Row title="Lihat skor aktivitas" description={score && score.status !== 'insufficient_data' ? `${score.score}/100 · ${levelLabels[score.level]}` : 'Data belum cukup'} onPress={() => explore('score', reading.at)} />
          <Row title="Siapkan perlengkapan" onPress={() => explore('gear', reading.at)} />
          <Row title="Lihat hujan dan perjalanan" description="Prakiraan per jam · Mode B" onPress={() => explore('rain', reading.at)} />
        </Section>

        <View style={s.section}>
          <View style={ui.between}>
            <Text accessibilityRole="header" style={[ui.heading, ui.grow]}>Prakiraan per jam</Text>
            <Text style={ui.small}>{result.data?.timezone}</Text>
          </View>
          <View style={s.hourGroup}>
            <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ gap: 4, padding: 8 }}>
              {forecast.slice(0, 12).map(hour => (
                <HourTile key={hour.at} hour={hour} active={hour.at === reading.at} onPress={() => setSelected(hour.at)} />
              ))}
            </ScrollView>
          </View>
          <Row title="Lihat prakiraan 48 jam" onPress={() => explore('forecast', reading.at)} />
        </View>

        <View style={s.section}>
          <Text accessibilityRole="header" style={ui.heading}>Indikator lingkungan</Text>
          <View style={ui.group}>
            <View style={[ui.row, s.metric]}>
              <Wind size={19} color={color.ink} />
              <Text style={[ui.body, ui.grow]}>Kualitas udara</Text>
              <Text style={s.entryTitle}>{reading.aqi} <Text style={ui.small}>US AQI</Text></Text>
            </View>
            <View style={[ui.row, s.metric, ui.groupDivider]}>
              <Sun size={19} color={color.ink} />
              <Text style={[ui.body, ui.grow]}>Indeks UV</Text>
              <Text style={s.entryTitle}>{reading.uv}</Text>
            </View>
          </View>
          <Row title="Lihat detail indikator" onPress={() => explore('indicator', reading.at)} />
          <Text style={ui.small}>Prakiraan dapat berubah. Gunakan bersama kondisi di sekitarmu.</Text>
          <Text style={ui.small}>Sumber: data prakiraan lokal · {localDay(result.data!.updatedAt)} {localClock(result.data!.updatedAt)} WIB.</Text>
        </View>
      </>}
    </Page>
  );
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

export function Plan({ result, profile, openGear }: { result: Result; profile: ProfileData; openGear: (at?: number) => void }) {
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
  home: { gap: 24, paddingTop: 20 },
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
