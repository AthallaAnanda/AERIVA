import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { Activity, Bike, Footprints, MapPin, Sun } from 'lucide-react-native';
import { activities, validateSignIn } from './ApiService';
import { cities, defaults, minutes, sensitivities, toggle } from './domain';
import type { City, Preferences, Sensitivity } from './domain';
import { Choice, Field, Message, Section } from './Controls';
import { Action, Brand, color, Landscape, Page, Title, ui } from './ui';

export function Account({ exists, signIn }: { exists: (email: string) => boolean; signIn: (email: string, name?: string) => void }) {
  const [screen, setScreen] = useState<'welcome' | 'login' | 'register' | 'reset'>('welcome');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [resetReady, setResetReady] = useState(false);
  const changeScreen = (next: typeof screen) => {
    setScreen(next); setError(''); setResetReady(false); setPassword(''); setConfirm(''); setVisible(false);
  };
  const submit = () => {
    const account = email.trim().toLowerCase();
    const invalid = validateSignIn(account, screen === 'reset' ? 'not-a-password' : password);
    if (invalid) { setError(invalid.message); return; }
    if (screen === 'reset') { setError(''); setResetReady(true); return; }
    if (screen === 'register') {
      if (!name.trim()) { setError('Masukkan nama lengkap.'); return; }
      if (password !== confirm) { setError('Konfirmasi kata sandi harus sama.'); return; }
      if (exists(account)) { setError('Email ini sudah digunakan di perangkat. Pilih Masuk.'); return; }
    }
    // Local flow only. Credentials are never stored or sent.
    signIn(account, screen === 'register' ? name.trim() : undefined);
  };
  return <Page standalone backgroundColor={color.white}>
    {screen === 'welcome' ? <>
      <View style={{ alignItems: 'center', justifyContent: 'center', minHeight: 300, gap: 16 }}>
        <Image source={require('../assets/aeriva-symbol-status.png')} resizeMode="contain" style={{ width: 104, height: 72 }} />
        <Text style={{ color: color.ink, fontSize: 44, fontWeight: '700', letterSpacing: 5 }}>AERIVA</Text>
        <Text style={[ui.body, { textAlign: 'center' }]}>Know your environment. Plan your day.</Text>
      </View>
      <Action label="Buat akun" onPress={() => changeScreen('register')} />
      <Action label="Masuk" onPress={() => changeScreen('login')} secondary />
    </> : <>
      <Title title={screen === 'login' ? 'Welcome back' : screen === 'register' ? 'Create your account' : 'Reset your password'} description={screen === 'login' ? 'Log in to view your outlook.' : screen === 'register' ? 'Create an account to save your preferences.' : 'Enter your email to request a reset link.'} />
      {screen !== 'reset' && <Message>Gunakan email dan kata sandi fiktif. Sesi ini hanya berlaku di perangkat ini.</Message>}
      {screen === 'register' && <Field label="Nama lengkap" value={name} onChangeText={setName} />}
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      {screen !== 'reset' && <>
        <Field label="Kata sandi" value={password} onChangeText={setPassword} secureTextEntry={!visible} placeholder="Minimal 8 karakter" />
        {screen === 'register' && <Field label="Konfirmasi kata sandi" value={confirm} onChangeText={setConfirm} secureTextEntry={!visible} />}
        <Choice title="Tampilkan kata sandi" checked={visible} onPress={() => setVisible(!visible)} multiple />
      </>}
      {Boolean(error) && <Message error>{error}</Message>}
      {resetReady && <Message>Permintaan tidak dikirim. Pengaturan ulang kata sandi melalui email belum tersedia.</Message>}
      <Action label={screen === 'login' ? 'Masuk' : screen === 'register' ? 'Buat akun' : 'Periksa alamat email'} onPress={submit} />
      {screen === 'login' && <><Action label="Lupa kata sandi" onPress={() => changeScreen('reset')} secondary /><Action label="Buat akun" onPress={() => changeScreen('register')} secondary /></>}
      <Action label={screen === 'reset' ? 'Kembali ke Masuk' : 'Kembali'} onPress={() => changeScreen(screen === 'reset' ? 'login' : 'welcome')} secondary />
    </>}
  </Page>;
}

const coordinates: Record<City, [number, number]> = { Bandung: [-6.92, 107.62], Jakarta: [-6.18, 106.83], Yogyakarta: [-7.8, 110.37], Surabaya: [-7.2746, 112.758] };
const activityArt = [
  [Footprints, color.peach], [Activity, color.lilac], [Bike, color.mint],
  [MapPin, color.peach], [Sun, color.lilac],
] as const;

export function validateWindows(prefs: Preferences) {
  for (const [start, end] of [[prefs.activeStart, prefs.activeEnd], [prefs.departStart, prefs.departEnd], [prefs.returnStart, prefs.returnEnd]]) {
    if (!start && !end) continue;
    const from = minutes(start), until = minutes(end);
    if (from === null || until === null || until <= from) return 'Gunakan format JJ:MM dan isi waktu selesai setelah waktu mulai.';
  }
  return '';
}

export function Setup({ initial = defaults, first, onSave }: { initial?: Preferences; first?: boolean; onSave: (prefs: Preferences) => void }) {
  const [prefs, setPrefs] = useState(initial);
  const [step, setStep] = useState(first ? 0 : 1);
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(false);
  const set = (patch: Partial<Preferences>) => setPrefs(current => ({ ...current, ...patch }));
  const titles = ['Selamat datang di Aeriva', 'Atur lokasi', 'Apa yang perlu diperhatikan?', 'Apa aktivitas pilihanmu?', 'Preferensi siap digunakan'];
  const move = (next: number) => { setError(''); setStep(next); };
  async function locate() {
    if (locating) return;
    setLocating(true); setError('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') throw new Error();
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const near = [...cities].sort((a, b) => distance(a) - distance(b))[0];
      function distance(city: City) { return Math.hypot(coords.latitude - coordinates[city][0], coords.longitude - coordinates[city][1]); }
      if (distance(near) > 0.65) { setError('Wilayahmu belum tersedia. Pilih kota di bawah.'); return; }
      set({ city: near });
    } catch {
      setError('Lokasi perangkat belum bisa digunakan. Pilih kota secara manual.');
    } finally { setLocating(false); }
  }
  function next() {
    if (step === 3) {
      const invalid = validateWindows(prefs);
      if (invalid) { setError(invalid); return; }
    }
    if (step === 4) onSave(prefs); else move(step + 1);
  }
  return <Page key={step} standalone={first} backgroundColor={color.white}>
    <Brand />
    <Title label={first ? `Langkah ${step + 1} dari 5` : 'Preferensi'} title={titles[step]} />
    {step === 0 && <>
      <View style={{ height: 168, backgroundColor: color.peach, borderRadius: 22 }}><Landscape /></View>
      <Message>Kenali lingkungan, lihat insight yang sesuai dengan preferensimu, dan rencanakan aktivitas di luar.</Message>
    </>}
    {step === 1 && <>
      <Action label={locating ? 'Mencari lokasi…' : 'Gunakan lokasi perangkat'} onPress={() => void locate()} secondary />
      <Section title="Pilih kota">
        <View accessibilityRole="radiogroup" accessibilityLabel="Kota" style={{ gap: 8 }}>
          {cities.map(city => <Choice key={city} title={city} checked={prefs.city === city} onPress={() => set({ city })} />)}
        </View>
      </Section>
    </>}
    {step === 2 && <>
      <Message>Pilih faktor lingkungan yang ingin kamu perhatikan. Kamu bisa melewati langkah ini.</Message>
      {(Object.keys(sensitivities) as Sensitivity[]).map(key => <Choice multiple key={key} title={sensitivities[key]} checked={prefs.sensitivity.includes(key)} onPress={() => set({ sensitivity: toggle(prefs.sensitivity, key) })} />)}
      <Choice title="Tidak ada preferensi khusus" checked={!prefs.sensitivity.length} onPress={() => set({ sensitivity: [] })} multiple />
    </>}
    {step === 3 && <>
      <View accessibilityRole="radiogroup" accessibilityLabel="Aktivitas pilihan" style={{ gap: 8 }}>
        {activities.map((activity, index) => {
          const [Icon, backgroundColor] = activityArt[index];
          return <Choice key={activity} title={activity} checked={prefs.activity === activity} onPress={() => set({ activity })} artwork={
            <View aria-hidden style={{ width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor }}>
              <Icon size={22} color={color.ink} />
            </View>
          } />;
        })}
      </View>
      <Section title="Jam aktivitas · opsional">
        <Field label="Mulai aktivitas" value={prefs.activeStart} onChangeText={activeStart => set({ activeStart })} placeholder="07:00" />
        <Field label="Selesai aktivitas" value={prefs.activeEnd} onChangeText={activeEnd => set({ activeEnd })} placeholder="09:00" />
      </Section>
      {(prefs.activity === 'Perjalanan harian' || !first) && <Section title="Jam perjalanan · opsional">
        <Field label="Mulai berangkat" value={prefs.departStart} onChangeText={departStart => set({ departStart })} placeholder="06:30" />
        <Field label="Batas berangkat" value={prefs.departEnd} onChangeText={departEnd => set({ departEnd })} placeholder="08:00" />
        <Field label="Mulai pulang" value={prefs.returnStart} onChangeText={returnStart => set({ returnStart })} placeholder="16:30" />
        <Field label="Batas pulang" value={prefs.returnEnd} onChangeText={returnEnd => set({ returnEnd })} placeholder="18:00" />
      </Section>}
    </>}
    {step === 4 && <View style={ui.card}>
      <Text style={ui.heading}>{prefs.city} · {prefs.activity}</Text>
      <Text style={ui.body}>{prefs.sensitivity.map(key => sensitivities[key]).join(', ') || 'Tidak ada sensitivitas khusus.'}</Text>
      {Boolean(prefs.activeStart) && <Text style={ui.body}>Aktivitas: {prefs.activeStart}–{prefs.activeEnd}</Text>}
      {Boolean(prefs.departStart) && <Text style={ui.body}>Berangkat: {prefs.departStart}–{prefs.departEnd}</Text>}
      {Boolean(prefs.returnStart) && <Text style={ui.body}>Pulang: {prefs.returnStart}–{prefs.returnEnd}</Text>}
    </View>}
    {Boolean(error) && <Message error>{error}</Message>}
    <Action label={step === 4 ? first ? 'Buka beranda' : 'Simpan preferensi' : 'Lanjutkan'} onPress={next} />
    {step > (first ? 0 : 1) && <Action label="Kembali" onPress={() => move(step - 1)} secondary />}
    {first && step === 0 && <Action label="Lewati pengantar" onPress={() => move(1)} secondary />}
    {step === 2 && <Action label="Lewati sensitivitas" onPress={() => { set({ sensitivity: [] }); move(3); }} secondary />}
  </Page>;
}
