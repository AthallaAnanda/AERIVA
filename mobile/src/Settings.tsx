import { useState } from 'react';
import { Text, View } from 'react-native';
import { activities } from './ApiService';
import type { Outlook } from './ApiService';
import { Choice, Field, Message, Row, Section } from './Controls';
import { factors, gearLabels, localClock, localDay, minutes, notices, sensitivities, toggle } from './domain';
import type { ProfileData } from './domain';
import { confirmLocal } from './Journal';
import type { Update } from './local';
import { levelLabels, recommendations, scoreFor } from './planning';
import { Action, Brand, color, Page, Title, ui } from './ui';

type SettingsView = 'profile' | 'account' | 'notifications' | 'widget' | 'gear' | 'privacy' | 'about' | 'sources';

export function Settings({ email, profile, update, editPreferences, signOut, outlook }: {
  email: string; profile: ProfileData; update: Update; editPreferences: () => void; signOut: () => void; outlook?: Outlook;
}) {
  const prefs = profile.preferences!;
  const [view, setView] = useState<SettingsView>('profile');
  const [name, setName] = useState(profile.name);
  const [quietStart, setQuietStart] = useState(profile.quietStart);
  const [quietEnd, setQuietEnd] = useState(profile.quietEnd);
  const [briefAt, setBriefAt] = useState(profile.briefAt);
  const [feedback, setFeedback] = useState('');
  const [widgetSize, setWidgetSize] = useState<'Kecil' | 'Sedang'>('Kecil');
  const [widgetState, setWidgetState] = useState<'Tersedia' | 'Data lama' | 'Belum diatur' | 'Gagal dimuat'>('Tersedia');
  const titles: Record<SettingsView, string> = { profile: 'Profil', account: 'Ubah nama', notifications: 'Notifikasi', widget: 'Widget Aeriva', gear: 'Perlengkapan', privacy: 'Privasi & data', about: 'Tentang Aeriva', sources: 'Sumber data' };
  const open = (next: SettingsView) => { setFeedback(''); setView(next); };
  const plan = outlook ? recommendations(outlook, profile).recommended : undefined;
  const current = outlook?.hours[0];
  const score = current && scoreFor(current, profile, profile.widgetActivity ?? prefs.activity);
  const scoreLabel = score && score.status !== 'insufficient_data' ? `${score.score}/100 · ${levelLabels[score.level]}` : 'Skor belum tersedia';
  return <Page top backgroundColor={color.white}>
    <Brand />
    <Title title={titles[view]} />
    {view === 'profile' && <>
      <Section title="Akun">
        <Row title={profile.name} description={email} onPress={() => { setName(profile.name); open('account'); }} />
      </Section>
      <Section title="Preferensi">
        <Row title="Ubah lokasi dan aktivitas" description={`${prefs.city} · ${prefs.activity}`} onPress={editPreferences} />
        {prefs.sensitivity.length > 0 && <Message>{prefs.sensitivity.map(key => sensitivities[key]).join(', ')}</Message>}
        <Row title="Atur notifikasi" onPress={() => open('notifications')} />
        <Row title="Atur widget" onPress={() => open('widget')} />
        <Row title="Atur perlengkapan" onPress={() => open('gear')} />
      </Section>
      <Section title="Aplikasi">
        <Row title="Lihat sumber data" onPress={() => open('sources')} />
        <Row title="Kelola privasi dan data" onPress={() => open('privacy')} />
        <Row title="Tentang Aeriva" onPress={() => open('about')} />
      </Section>
      <Action label="Keluar" onPress={signOut} secondary />
    </>}
    {view === 'account' && <>
      <Field label="Nama lengkap" value={name} onChangeText={setName} />
      <Message>{email}</Message>
      <Action label="Simpan nama" onPress={() => {
        if (!name.trim()) { setFeedback('Masukkan nama lengkap.'); return; }
        update({ name: name.trim() }); open('profile');
      }} />
    </>}
    {view === 'notifications' && <>
      <Message>Pilih jenis notifikasi dan jam tenang. Pengaturan ini tidak mengirim notifikasi perangkat.</Message>
      {notices.map(title => <Choice key={title} title={title} checked={profile.notifications.includes(title)} onPress={() => update(current => ({ notifications: toggle(current.notifications, title) }))} multiple />)}
      <Field label="Jam ringkasan harian" value={briefAt} onChangeText={setBriefAt} placeholder="07:00" />
      <Field label="Mulai jam tenang" value={quietStart} onChangeText={setQuietStart} placeholder="22:00" />
      <Field label="Akhir jam tenang" value={quietEnd} onChangeText={setQuietEnd} placeholder="06:00" />
      <Action label="Simpan jadwal" onPress={() => {
        if ([briefAt, quietStart, quietEnd].some(time => minutes(time) === null) || quietStart === quietEnd) {
          setFeedback('Isi jam dengan format JJ:MM dan gunakan jam tenang yang berbeda.'); return;
        }
        update({ briefAt, quietStart, quietEnd }); setFeedback('Jadwal tersimpan di perangkat.');
      }} />
      <Section title="Pratinjau notifikasi">
        {profile.notifications.length ? profile.notifications.map(title => <View key={title} style={ui.card}>
          <Text style={ui.heading}>{title}</Text>
          <Message>{title === notices[0] ? `${prefs.city} · ${current?.temperature ?? '–'}°C · ${scoreLabel}`
            : title === notices[1] ? `Peluang hujan ${current?.rain ?? '–'}% pada prakiraan per jam.`
              : plan ? `Waktu yang disarankan mulai ${localClock(Date.parse(plan.start))} WIB.` : 'Belum ada waktu yang disarankan.'}</Message>
        </View>) : <Message>Pilih jenis notifikasi untuk melihat isinya.</Message>}
      </Section>
    </>}
    {view === 'widget' && <>
      <Message>Pratinjau tampilan layar utama. Pemasangan widget Android memerlukan versi aplikasi yang mendukung widget.</Message>
      <Choice title="Tampilkan nama kota" checked={profile.widgetCity} onPress={() => update({ widgetCity: !profile.widgetCity })} multiple />
      <Section title="Aktivitas yang ditampilkan">
        {activities.map(activity => <Choice key={activity} title={activity} checked={(profile.widgetActivity ?? prefs.activity) === activity} onPress={() => update({ widgetActivity: activity })} />)}
      </Section>
      <Section title="Ukuran dan kondisi">
        {(['Kecil', 'Sedang'] as const).map(value => <Choice key={value} title={value} checked={value === widgetSize} onPress={() => setWidgetSize(value)} />)}
        {(['Tersedia', 'Data lama', 'Belum diatur', 'Gagal dimuat'] as const).map(value => <Choice key={value} title={value} checked={value === widgetState} onPress={() => setWidgetState(value)} />)}
      </Section>
      <View style={[ui.card, { backgroundColor: color.lilac }]}>
        <Text style={ui.heading}>Aeriva{profile.widgetCity && widgetState !== 'Belum diatur' ? ` · ${prefs.city}` : ''}</Text>
        <Message>{widgetState === 'Belum diatur' ? 'Buka Aeriva untuk mengatur.' : widgetState === 'Gagal dimuat' ? 'Prakiraan belum bisa dimuat.' : `${widgetState === 'Data lama' ? 'Data lama · ' : ''}${scoreLabel}`}</Message>
        {(widgetState === 'Tersedia' || widgetState === 'Data lama') && <>
          <Text style={ui.small}>{plan ? `Waktu terbaik: ${localClock(Date.parse(plan.start))} WIB` : 'Waktu terbaik belum tersedia'}</Text>
          {widgetSize === 'Sedang' && <Text style={ui.small}>Peluang hujan {current?.rain ?? '–'}% · {profile.widgetActivity ?? prefs.activity}</Text>}
          {outlook && <Text style={ui.small}>Diperbarui {localDay(outlook.updatedAt)} · {localClock(outlook.updatedAt)} WIB</Text>}
        </>}
      </View>
      <Message>Jika widget tersedia pada versi Android, tekan lama layar utama, buka Widget, lalu pilih Aeriva.</Message>
    </>}
    {view === 'gear' && <>
      <Message>Pilih item yang boleh muncul ketika kondisi membutuhkannya.</Message>
      {Object.entries(gearLabels).map(([id, label]) => <Choice key={id} title={label} checked={!profile.hiddenGear.includes(id)} onPress={() => update(current => ({ hiddenGear: toggle(current.hiddenGear, id) }))} multiple />)}
    </>}
    {view === 'privacy' && <>
      <Message>Riwayat dan preferensi disimpan di perangkat ini dan tidak disinkronkan. Data dapat hilang jika aplikasi dihapus. Tindakan di bawah tidak menghapus profil lokal.</Message>
      <Action label="Hapus catatan sesi" onPress={() => confirmLocal('Hapus semua sesi?', 'Catatan sesi, timer, dan check-in terkait akan hilang.', () => update({ sessions: [], timer: null, adapt: false }))} secondary />
      <Action label="Hapus check-in kenyamanan" onPress={() => confirmLocal('Hapus semua check-in?', 'Catatan sesi tetap tersimpan.', () => update(current => ({ sessions: current.sessions.map(({ checkIn: _checkIn, ...session }) => session), adapt: false })))} secondary />
      <Action label="Atur ulang preferensi" onPress={() => confirmLocal('Atur ulang preferensi?', 'Aeriva akan membuka kembali pengaturan awal. Catatan sesi tetap tersimpan.', () => update({ preferences: null, hiddenGear: [], checkedGear: { day: '', ids: [] } }))} secondary />
    </>}
    {view === 'about' && <Message>Aeriva membantu kamu memahami kondisi lingkungan dan merencanakan aktivitas luar ruang. Informasi bukan diagnosis atau penilaian keselamatan medis.</Message>}
    {view === 'sources' && <Message>Prakiraan dan skor menggunakan kumpulan data lokal untuk Bandung, Jakarta, dan Yogyakarta. Direktori faskes bukan data langsung. Referensi edukasi tersedia di setiap artikel. Faktor skor: {Object.values(factors).join(', ')}.</Message>}
    {Boolean(feedback) && <Message>{feedback}</Message>}
    {view !== 'profile' && <Action label="Kembali ke profil" onPress={() => open('profile')} secondary />}
  </Page>;
}
