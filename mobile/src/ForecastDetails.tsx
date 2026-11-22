import { useState } from 'react';
import { Text, View } from 'react-native';
import type { Hour, Outlook } from './ApiService';
import { localClock, localDay, factors, levels, toggle } from './domain';
import type { ProfileData } from './domain';
import { Choice, Message, Row, Section } from './Controls';
import type { Update } from './local';
import { commute, emphasis, levelLabels, recommendedGear, scoreFor } from './planning';
import { Action, color, Page, Title, ui } from './ui';

export type ForecastView = 'forecast' | 'indicator' | 'rain' | 'score' | 'gear';
const titles: Record<ForecastView, string> = {
  forecast: 'Prakiraan 48 jam', indicator: 'Detail indikator', rain: 'Hujan & perjalanan', score: 'Skor aktivitas', gear: 'Siapkan perlengkapan',
};
const dateLabel = (at: number) => `${localDay(at)} · ${localClock(at)} WIB`;
const timeSpan = (from: string, until: string) => `${localDay(Date.parse(from))} · ${localClock(Date.parse(from))}–${localClock(Date.parse(until))} WIB`;
type Group = { first: Hour; last: Hour };

export function ForecastDetails({ initial, at, outlook, stale, profile, update, editPreferences }: {
  initial: ForecastView; at?: number; outlook?: Outlook; stale?: boolean; profile: ProfileData; update: Update; editPreferences: () => void;
}) {
  const prefs = profile.preferences!;
  const [view, setView] = useState(initial);
  const [selected, setSelected] = useState(at);
  const [explain, setExplain] = useState(false);
  const hour = outlook?.hours.find(row => row.at === selected) ?? outlook?.hours[0];
  const groups: Group[] = [];
  if (outlook) for (let i = 0; i < outlook.hours.length; i += 3) groups.push({ first: outlook.hours[i], last: outlook.hours[Math.min(i + 2, outlook.hours.length - 1)] });
  const score = hour && scoreFor(hour, profile);
  const items = hour ? recommendedGear(hour, profile).filter(row => !profile.hiddenGear.includes(row.id)) : [];
  const today = localDay();
  const checks = profile.checkedGear.day === today ? profile.checkedGear.ids : [];
  const data = hour && levels(hour);
  return <Page backgroundColor={color.white}>
    <Title title={titles[view]} description={outlook?.city ?? prefs.city} />
    {!hour || !outlook ? <Message>Prakiraan belum tersedia. Kembali ke Beranda untuk memuat ulang.</Message> : <>
      <Text style={ui.small}>{stale ? 'Data tersimpan' : 'Data prakiraan lokal'} · {dateLabel(outlook.updatedAt)}</Text>
      {view === 'forecast' && <>
        <View style={[ui.card, { backgroundColor: color.peach }]}>
          <Text style={ui.heading}>{dateLabel(hour.at)}</Text>
          <Message>{hour.temperature}°C · AQI {hour.aqi} · UV {hour.uv} · peluang hujan {hour.rain}%</Message>
          <Row title="Lihat detail indikator" onPress={() => setView('indicator')} />
          <Row title="Lihat skor aktivitas" onPress={() => setView('score')} />
        </View>
        <Section title="Pilih blok tiga jam">
          {groups.map(({ first, last }) => <Choice key={first.at} title={`${dateLabel(first.at)} – ${localClock(last.at + 3600000)}`} checked={hour.at >= first.at && hour.at <= last.at} onPress={() => setSelected(first.at)} />)}
        </Section>
      </>}
      {view === 'indicator' && <>
        <Message>{dateLabel(hour.at)}</Message>
        <Section title="Kondisi lingkungan">
          <View style={ui.card}><Text style={ui.heading}>Kualitas udara · {hour.aqi} US AQI</Text><Message>{levelLabels[data!.air]}. AQI merangkum kualitas udara. PM2.5 tidak tersedia.</Message></View>
          <View style={ui.card}><Text style={ui.heading}>Panas · {hour.temperature}°C</Text><Message>{levelLabels[data!.heat]}. Kelembapan {hour.humidity}%; kategori panas menggunakan suhu.</Message></View>
          <View style={ui.card}><Text style={ui.heading}>UV · {hour.uv}</Text><Message>{levelLabels[data!.uv]}. Pertimbangkan tempat teduh jika UV meningkat.</Message></View>
          <View style={ui.card}><Text style={ui.heading}>Cuaca · peluang hujan {hour.rain}%</Text><Message>{hour.sunny ? 'Cerah berawan' : 'Berawan'}. Ini perkiraan per jam, bukan pengamatan langsung.</Message></View>
        </Section>
      </>}
      {view === 'rain' && <>
        <Section title="Prakiraan hujan · Mode B">
          <Message>Prakiraan per jam. Bukan nowcast menit ke menit.</Message>
          {outlook.hours.slice(0, 6).map(row => <View key={row.at} style={[ui.card, ui.between]}>
            <Text style={ui.label}>{localClock(row.at)} WIB</Text>
            <Text style={ui.body}>{row.rain}%</Text>
            <View style={{ width: '35%', height: 8, borderRadius: 4, backgroundColor: color.lilac }}>
              <View style={{ width: `${row.rain}%`, height: 8, borderRadius: 4, backgroundColor: color.accent }} />
            </View>
          </View>)}
        </Section>
        <Section title="Jam perjalanan">
          {([['Berangkat', prefs.departStart, prefs.departEnd], ['Pulang', prefs.returnStart, prefs.returnEnd]] as const).map(([label, from, until]) => {
            const recommendation = stale ? null : commute(outlook, prefs, from, until);
            return <View key={label} style={ui.card}>
              <Text style={ui.heading}>{label}</Text>
              <Message>{stale ? 'Muat ulang prakiraan sebelum membandingkan jam perjalanan.' : recommendation?.recommended ? timeSpan(recommendation.recommended.start, recommendation.recommended.end) : recommendation ? (recommendation.reasons?.[0] ?? 'Data belum cukup untuk membandingkan jam.') : 'Rentang waktu belum diatur.'}</Message>
              {recommendation?.recommended && recommendation.reasons?.map(reason => <Text key={reason} style={ui.small}>{reason}</Text>)}
              {recommendation?.recommended && <Action label={`Lihat perlengkapan ${label.toLowerCase()}`} onPress={() => {
                setSelected(Date.parse(recommendation.recommended!.start)); setView('gear');
              }} secondary />}
            </View>;
          })}
          <Action label="Atur jam perjalanan" onPress={editPreferences} secondary />
          <Action label="Lihat perlengkapan" onPress={() => setView('gear')} secondary />
        </Section>
        <Section title="Peringatan resmi BMKG"><Message>Sumber peringatan belum terhubung. Ini tidak berarti tidak ada peringatan di wilayahmu.</Message></Section>
        <Text style={ui.small}>Saran membandingkan kondisi, bukan lalu lintas, rute, atau keselamatan berkendara.</Text>
      </>}
      {view === 'score' && <>
        <View style={[ui.card, { backgroundColor: color.lilac }]}>
          <Text style={ui.label}>{prefs.activity} · {dateLabel(hour.at)}</Text>
          {score && score.status !== 'insufficient_data' ? <>
            <Text style={ui.title}>{score.score}/100</Text>
            <Text style={ui.heading}>{levelLabels[score.level]}</Text>
            <Message>{score.primary.length ? `Faktor utama: ${score.primary.map(key => factors[key].toLowerCase()).join(', ')}.` : 'Tidak ada faktor utama pada level di atas 0.'}</Message>
          </> : <Message>Data belum cukup untuk menghitung skor.</Message>}
        </View>
        <Action label={explain ? 'Tutup penjelasan skor' : 'Lihat cara skor dihitung'} onPress={() => setExplain(!explain)} secondary />
        {explain && <Section title="Cara skor dihitung">
          <Message>Level 0–3 dikonversi ke 100, 70, 40, dan 10, lalu dirata-ratakan sesuai bobot aktivitas. Faktor level tertinggi dapat membatasi skor.</Message>
          {score && score.status !== 'insufficient_data' && score.readings.map(row => <Text key={row.name} style={ui.body}>{factors[row.name]} · level {row.level} · bobot {row.weight}</Text>)}
          <Message>{emphasis(profile).length ? `Bobot tambahan: ${emphasis(profile).map(key => factors[key].toLowerCase()).join(', ')}.` : 'Tidak ada penyesuaian sensitivitas.'}</Message>
          {profile.adapt && <Text style={ui.small}>Penekanan dari Pola kenyamanan digunakan bila polanya cukup kuat; level lingkungan tetap.</Text>}
        </Section>}
        <Action label="Lihat perlengkapan" onPress={() => setView('gear')} />
        <Text style={ui.small}>Skor membandingkan kondisi lingkungan, bukan kebugaran atau keselamatan medis.</Text>
      </>}
      {view === 'gear' && <>
        <Message>Untuk {dateLabel(hour.at)}. Centang item yang sudah disiapkan; centang direset setiap hari.</Message>
        {!items.length && <Message>Tidak ada perlengkapan tambahan untuk kondisi ini.</Message>}
        {items.map(row => <View key={row.id} style={ui.card}>
          <Choice title={row.label} checked={checks.includes(row.id)} onPress={() => update(current => ({
            checkedGear: { day: today, ids: toggle(current.checkedGear.day === today ? current.checkedGear.ids : [], row.id) },
          }))} multiple />
          <Text style={ui.small}>{row.reason}</Text>
          <Action label={`Sembunyikan ${row.label.toLowerCase()}`} onPress={() => update(current => ({
            hiddenGear: current.hiddenGear.includes(row.id) ? current.hiddenGear : [...current.hiddenGear, row.id],
          }))} secondary />
        </View>)}
        {profile.hiddenGear.length > 0 && <Action label="Tampilkan semua perlengkapan" onPress={() => update({ hiddenGear: [] })} secondary />}
      </>}
    </>}
    {view !== initial && <Action label={`Kembali ke ${titles[initial].toLowerCase()}`} onPress={() => setView(initial)} secondary />}
  </Page>;
}
