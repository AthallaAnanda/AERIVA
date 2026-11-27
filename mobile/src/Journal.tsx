import { useState } from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import { activities, forecast } from './ApiService';
import type { Activity } from './ApiService';
import { Choice, Field, Message, Row, Section } from './Controls';
import { comfortRatings, comfortTags, dayTime, factors, localClock, localDay, pattern, sessionError, summarizeSession, toggle } from './domain';
import type { ProfileData, Session } from './domain';
import type { Update } from './local';
import { Action, Brand, color, Page, Title, ui } from './ui';

const hour = 3600000;
const duration = (start: number, end: number) => `${Math.round((end - start) / 60000)} menit`;
const snapshot = (row: Pick<Session, 'start' | 'end' | 'city'>) => {
  const from = Math.floor(row.start / hour) * hour;
  return summarizeSession(row.start, row.end, forecast(row.city, from, Math.ceil((row.end - from) / hour)));
};
const exposureNames = ['UV', 'Panas', 'Kualitas udara'];
const units = ['indeks UV·jam', 'poin', 'poin'];
const precision = (value: number) => value.toLocaleString('id-ID', { maximumFractionDigits: 2 });
export function confirmLocal(title: string, body: string, action: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm(`${title}\n${body}`)) action();
  } else {
    Alert.alert(title, body, [{ text: 'Batal', style: 'cancel' }, { text: 'Hapus', style: 'destructive', onPress: action }]);
  }
}

export function Journal({ profile, update, openPlan }: { profile: ProfileData; update: Update; openPlan: () => void }) {
  const [tab, setTab] = useState<'upcoming' | 'logged'>('upcoming');
  const prefs = profile.preferences!;
  const [view, setView] = useState<'main' | 'form' | 'checkin' | 'exposure' | 'pattern'>('main');
  const [id, setId] = useState<string>();
  const [activity, setActivity] = useState<Activity>(prefs.activity);
  const [day, setDay] = useState(localDay());
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [rating, setRating] = useState<typeof comfortRatings[number]>();
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [dismissedPlan, setDismissedPlan] = useState('');
  const today = localDay();
  const recent = [...profile.sessions].sort((a, b) => b.start - a.start);
  const todays = recent.filter(row => localDay(row.start) === today);
  const insights = pattern(recent);
  const target = recent.find(row => row.id === id);
  const candidate = [[prefs.returnStart, prefs.returnEnd], [prefs.activeStart, prefs.activeEnd], [prefs.departStart, prefs.departEnd]]
    .map(([a, b]) => ({ a, b, start: dayTime(today, a), end: dayTime(today, b) }))
    .filter(row => Number.isFinite(row.end) && row.end <= Date.now() && !recent.some(existing => row.start < existing.end && row.end > existing.start))
    .sort((a, b) => b.end - a.end)[0];

  function open(next: typeof view) { setError(''); setView(next); }
  function edit(row?: Session, preset?: { start: number; end: number; activity?: Activity }) {
    const times = row ?? preset;
    setId(row?.id); setActivity(row?.activity ?? preset?.activity ?? prefs.activity);
    setDay(times ? localDay(times.start) : today);
    setFrom(times ? localClock(times.start) : ''); setUntil(times ? localClock(times.end) : '');
    open('form');
  }
  function check(row: Session) {
    setId(row.id); setRating(row.checkIn?.rating); setTags(row.checkIn?.tags ?? []); open('checkin');
  }
  function save(start = dayTime(day, from), end = dayTime(day, until), kind = activity, city = target?.city ?? prefs.city, editingId = id, fromTimer = false) {
    const invalid = sessionError(start, end, recent, editingId);
    if (invalid) { setError(invalid); return; }
    const row: Session = { id: editingId || String(Date.now()), activity: kind, city, start, end, exposure: null };
    const sample = snapshot(row);
    row.exposure = sample?.exposure ?? null;
    const previous = recent.find(item => item.id === editingId);
    if (previous?.checkIn && sample) row.checkIn = { ...previous.checkIn, levels: sample.snapshot };
    update(current => ({ sessions: [...current.sessions.filter(item => item.id !== row.id), row], ...(fromTimer ? { timer: null } : {}) }));
    if (editingId) open('main'); else check(row);
  }
  function saveCheckIn() {
    if (!target || !rating) { setError('Pilih tingkat kenyamanan.'); return; }
    const data = snapshot(target);
    if (!data) { setError('Data lingkungan untuk sesi ini belum cukup.'); return; }
    update(current => ({ sessions: current.sessions.map(row => row.id === id ? { ...row, checkIn: { rating, tags, levels: data.snapshot } } : row) }));
    open('pattern');
  }
  return <Page top backgroundColor={color.white}>
    <Brand />
    <Title title={{ main: 'Activities', form: id ? 'Ubah sesi' : 'Catat sesi luar ruang', checkin: 'Bagaimana rasanya?', exposure: 'Estimasi paparan', pattern: 'Pola kenyamanan' }[view]} />
    {view === 'main' && <>
      <View style={ui.row}>
        <View style={ui.grow}><Action label="Upcoming" secondary={tab !== 'upcoming'} onPress={() => setTab('upcoming')} /></View>
        <View style={ui.grow}><Action label="Logged" secondary={tab !== 'logged'} onPress={() => setTab('logged')} /></View>
      </View>
      {tab === 'upcoming' ? <>
        <Action label="Plan activity" onPress={openPlan} />
        <Section title="Upcoming">
          {!(profile.plans ?? []).length && <Message>Belum ada rencana. Pilih Plan activity untuk menyimpan waktu yang disarankan.</Message>}
          {(profile.plans ?? []).map(plan => <View key={plan.id} style={ui.card}>
            <Text style={ui.heading}>{plan.activity}</Text>
            <Message>{localDay(plan.start)} - {localClock(plan.start)}–{localClock(plan.end)} WIB - {plan.city}</Message>
            {plan.end <= Date.now() && <Action label="Catat sesi dari rencana" onPress={() => edit(undefined, plan)} secondary />}
            <Action label="Hapus rencana" onPress={() => confirmLocal('Hapus rencana?', 'Rencana ini akan dihapus dari perangkat.', () => update(current => ({ plans: (current.plans ?? []).filter(item => item.id !== plan.id) })))} secondary />
          </View>)}
        </Section>
      </> : <>
      <View style={[ui.card, { backgroundColor: color.peach }]}>
        <Text style={ui.heading}>Catatan luar ruang</Text>
        <Message>Catat aktivitas untuk memahami paparan dan kenyamananmu. Riwayat tetap di perangkat ini.</Message>
        <Action label="Catat sesi" onPress={() => edit()} />
        {profile.timer ? <>
          <Message>{profile.timer.activity} · mulai {localClock(profile.timer.start)} WIB</Message>
          <Action label="Akhiri timer" onPress={() => {
            const timer = profile.timer!;
            if (localDay(timer.start) !== today) {
              setError('Timer melewati tengah malam. Batalkan timer, lalu catat sesi per hari.'); return;
            }
            setId(undefined);
            save(timer.start, Date.now(), timer.activity, timer.city, '', true);
          }} secondary />
          <Action label="Batalkan timer" onPress={() => { update({ timer: null }); setError(''); }} secondary />
        </> : <Action label="Mulai timer" onPress={() => update({ timer: { activity: prefs.activity, city: prefs.city, start: Date.now() } })} secondary />}
      </View>
      {candidate && dismissedPlan !== String(candidate.start) && <Section title="Konfirmasi rencana">
        <Message>Apakah kamu beraktivitas di luar sekitar {candidate.a}–{candidate.b} WIB?</Message>
        <Action label="Catat sesuai rencana" onPress={() => save(candidate.start, candidate.end, prefs.activity, prefs.city, '')} />
        <Action label="Ubah waktu" onPress={() => edit(undefined, candidate)} secondary />
        <Action label="Tidak" onPress={() => setDismissedPlan(String(candidate.start))} secondary />
      </Section>}
      <Section title="Ringkasan">
        <Row title="Estimasi paparan" description={profile.exposure ? `${todays.length} sesi hari ini` : 'Aktifkan jika ingin melihat estimasi'} onPress={() => open('exposure')} />
        <Row title="Pola kenyamanan" description={`${recent.filter(row => row.checkIn).length} check-in tersimpan`} onPress={() => open('pattern')} />
      </Section>
      <Section title="Riwayat sesi">
        {!recent.length && <Message>Belum ada sesi. Catat sesi untuk mulai mengisi jurnal.</Message>}
        {recent.map(row => <View key={row.id} style={ui.card}>
          <Text style={ui.heading}>{row.activity}</Text>
          <Message>{localDay(row.start)} · {localClock(row.start)}–{localClock(row.end)} WIB · {row.city}</Message>
          <Text style={ui.small}>{duration(row.start, row.end)}{row.checkIn ? ` · ${row.checkIn.rating}` : ''}</Text>
          {!row.checkIn && <Action label="Isi check-in" onPress={() => check(row)} secondary />}
          <Action label="Ubah sesi" onPress={() => edit(row)} secondary />
          <Action label="Hapus sesi" onPress={() => confirmLocal('Hapus sesi?', 'Check-in pada sesi ini juga akan terhapus.', () => update(current => ({ sessions: current.sessions.filter(item => item.id !== row.id) })))} secondary />
        </View>)}
      </Section>
      </>}
    </>}
    {view === 'form' && <>
      <Field label="Tanggal" placeholder="2026-11-22" value={day} onChangeText={setDay} />
      <View style={ui.row}>
        <View style={ui.grow}><Field label="Mulai (WIB)" placeholder="07:00" value={from} onChangeText={setFrom} /></View>
        <View style={ui.grow}><Field label="Selesai (WIB)" placeholder="08:00" value={until} onChangeText={setUntil} /></View>
      </View>
      <Section title="Aktivitas">
        {activities.map(value => <Choice key={value} title={value} checked={value === activity} onPress={() => setActivity(value)} />)}
      </Section>
      <Action label="Simpan sesi" onPress={() => save()} />
    </>}
    {view === 'checkin' && <>
      <Message>Nilai kenyamananmu setelah sesi. Pilihan ini bukan penilaian kesehatan.</Message>
      {comfortRatings.map(value => <Choice key={value} title={value} checked={value === rating} onPress={() => setRating(value)} />)}
      <Section title="Faktor yang terasa · opsional">
        {comfortTags.map(tag => <Choice key={tag} title={tag} checked={tags.includes(tag)} onPress={() => setTags(toggle(tags, tag))} multiple />)}
      </Section>
      <Action label="Simpan check-in" onPress={saveCheckIn} />
      <Action label="Lewati check-in" onPress={() => open('main')} secondary />
    </>}
    {view === 'exposure' && <>
      <Choice multiple title="Tampilkan estimasi paparan" checked={profile.exposure} onPress={() => update({ exposure: !profile.exposure })} />
      {profile.exposure && <>
        <Message>Estimasi berdasarkan sesi yang dicatat dan data prakiraan lokal. Naungan, masker, dan tabir surya tidak diperhitungkan. Ini bukan batas aman.</Message>
        {!todays.length ? <Message>Belum ada sesi tercatat hari ini.</Message> : <>
          <Section title="Hari ini">
            {exposureNames.map((name, index) => <View key={name} style={[ui.card, { backgroundColor: [color.lilac, color.peach, color.mint][index] }]}>
              <Text style={ui.heading}>{name}</Text>
              <Message>{todays.every(row => row.exposure) ? `${precision(todays.reduce((sum, row) => sum + (row.exposure?.[index] ?? 0), 0))} ${units[index]}` : 'Data belum lengkap'}</Message>
            </View>)}
          </Section>
          <Section title="Kontribusi per sesi">
            {todays.map(row => <View key={row.id} style={ui.card}>
              <Text style={ui.heading}>{row.activity} · {localClock(row.start)}</Text>
              <Message>{row.exposure ? row.exposure.map((value, index) => `${exposureNames[index]}: ${precision(value)} ${units[index]}`).join(' · ') : 'Estimasi tidak tersedia.'}</Message>
            </View>)}
          </Section>
        </>}
        <Text style={ui.small}>Persentase terhadap anggaran harian belum ditampilkan karena acuan belum ditetapkan di PRD.</Text>
      </>}
    </>}
    {view === 'pattern' && <>
      <Message>Kecenderungan dari catatanmu, bukan penyebab atau prediksi. Perlu minimal 14 check-in dan cukup catatan di setiap kelompok kondisi.</Message>
      {profile.hidePattern ? <Message>Insight disembunyikan.</Message> : insights.length ? insights.map(item => <View key={item.factor} style={[ui.card, { backgroundColor: color.lilac }]}>
        <Text style={ui.heading}>{factors[item.factor]}</Text>
        <Message>Saat level 2–3, {item.highCount} dari {item.highTotal} check-in dinilai Kurang nyaman. Saat level 0–1, {item.lowCount} dari {item.lowTotal} dinilai Kurang nyaman.</Message>
      </View>) : <Message>Belum ada pola yang cukup jelas dari {recent.filter(row => row.checkIn).length} check-in.</Message>}
      <Choice title="Sesuaikan penekanan insight dengan pola saya" checked={profile.adapt} onPress={() => update({ adapt: !profile.adapt })} multiple />
      <Text style={ui.small}>Jika aktif, faktor yang muncul bisa mendapatkan bobot tambahan pada skor. Level lingkungan tetap sama.</Text>
      <Action label={profile.hidePattern ? 'Tampilkan insight' : 'Sembunyikan insight'} onPress={() => update({ hidePattern: !profile.hidePattern })} secondary />
      <Action label="Hapus semua check-in" onPress={() => confirmLocal('Hapus semua check-in?', 'Catatan sesi tetap tersimpan.', () => update(current => ({
        sessions: current.sessions.map(({ checkIn: _checkIn, ...row }) => row), adapt: false,
      })))} secondary />
    </>}
    {Boolean(error) && <Message error>{error}</Message>}
    {view !== 'main' && <Action label="Kembali ke jurnal" onPress={() => open('main')} secondary />}
  </Page>;
}
