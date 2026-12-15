import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiError, courtSlotWindow, getFacilitySlots, getPublicFacilities, getPublicFacility, getSlotAssessment } from '../ApiService';
import type { CourtSlot, PublicFacility } from '../ApiService';
import { Button, colors, Field, Note, Page, Row } from '../pivot/PivotUI';

const disclaimer = 'Ketersediaan dari CourtSlot; bukan konfirmasi reservasi.';
const wib = { timeZone: 'Asia/Jakarta' };
const date = new Intl.DateTimeFormat('id-ID', { ...wib, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const time = new Intl.DateTimeFormat('id-ID', { ...wib, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const stamp = new Intl.DateTimeFormat('id-ID', { ...wib, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const facilityTypes: Record<string, string> = { park: 'Taman', sports_field: 'Lapangan olahraga', library: 'Perpustakaan' };
const readings: Record<string, string> = {
  'Air quality (US AQI)': 'Kualitas udara (US AQI)', 'Feels like': 'Suhu terasa', 'UV index': 'Indeks UV', 'Rain chance': 'Peluang hujan',
};
const slotLabels = { available: 'Tersedia', full: 'Penuh', closed: 'Ditutup' };
type SessionProps = { token: string; signInAgain: () => void };
type Slot = CourtSlot;

export function useLoad<T>(load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ load: typeof load; attempt: number; data?: T; error?: ApiError }>();
  useEffect(() => {
    let current = true;
    void load().then(data => { if (current) setResult({ load, attempt, data }); }).catch(error => {
      if (current) setResult({ load, attempt, error: error instanceof ApiError ? error : new ApiError(502, 'Data belum bisa dimuat.') });
    });
    return () => { current = false; };
  }, [load, attempt]);
  return { ...(result?.load === load && result.attempt === attempt ? result : undefined), reload: () => setAttempt(n => n + 1) };
}

export function CourtButton({ label, onPress, disabled = false, accessibilityLabel }: {
  label: string; onPress: () => void; disabled?: boolean; accessibilityLabel?: string;
}) {
  const light = useContext(PartnerLight);
  if (light) return <Button secondary {...{ onPress, disabled, accessibilityLabel }}>{label}</Button>;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, (pressed || disabled) && { opacity: 0.55 }]}>
    <Text style={styles.body}>{label}</Text>
  </Pressable>;
}

export function RequestStatus({ error, loading, reload, signInAgain }: {
  error?: ApiError; loading: string; reload: () => void; signInAgain: () => void;
}) {
  const light = useContext(PartnerLight);
  const styles = usePartnerStyles();
  if (!error) return <View style={styles.loading}>
    <ActivityIndicator color={light ? colors.ink : '#F5F5F7'} />
    <Text accessibilityLiveRegion="polite" style={styles.body}>{loading}</Text>
  </View>;
  return <View style={styles.group}>
    <Text accessibilityRole="alert" style={styles.body}>
      {error.status === 401 ? 'Sesi AERIVA berakhir. Masuk kembali untuk melanjutkan.' : error.message}
    </Text>
    {error.status !== 404 && <CourtButton label={error.status === 401 ? 'Masuk kembali' : 'Coba lagi'}
      onPress={error.status === 401 ? signInAgain : reload} />}
  </View>;
}

function facilityMeta(facility: PublicFacility) {
  return `${facilityKind(facility)} · ${facility.status === 'open' ? 'Terbuka' : 'Ditutup'}`;
}

export function CourtFacilities({ token, signInAgain, selectFacility, openHealthcare, independent }: SessionProps & {
  selectFacility: (id: string) => void; openHealthcare?: () => void; independent?: boolean;
}) {
  const load = useCallback(() => getPublicFacilities(token), [token]);
  const { data, error, reload } = useLoad(load);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const styles = usePartnerStyles();
  if (independent) {
    const term = query.trim().toLowerCase();
    const items = data?.items ?? [];
    const types = [...new Set(items.map(facilityKind))].sort();
    const visible = items.filter(facility => (!kind || facilityKind(facility) === kind)
      && `${facility.name} ${facility.address} ${facilityKind(facility)}`.toLowerCase().includes(term));
    return <>
      <Field label="Search facilities" value={query} onChangeText={setQuery} />
      {!data ? <RequestStatus {...{ error, reload, signInAgain }} loading="Memuat fasilitas CourtSlot…" /> : <>
        {!!types.length && <View accessibilityRole="radiogroup" accessibilityLabel="Facility type" style={styles.group}>
          <Row title="All" selected={!kind} onPress={() => setKind('')} />
          {types.map(type => <Row key={type} title={type} selected={kind === type} onPress={() => setKind(type)} />)}
        </View>}
        {visible.map(facility => <Row key={facility.id} title={facility.name}
          subtitle={[facilityMeta(facility), facility.address].filter(Boolean).join(' · ')} onPress={() => selectFacility(facility.id)} />)}
        {!visible.length && <Note>{items.length ? 'No matches. Change the search or category.' : 'Belum ada fasilitas publik di katalog CourtSlot.'}</Note>}
        {data.hasMore && <Note>Menampilkan 100 fasilitas pertama dari CourtSlot.</Note>}
        <CourtButton label="Muat ulang fasilitas" onPress={reload} />
      </>}
    </>;
  }
  return <View style={styles.group}>
    <Text accessibilityRole="header" style={styles.heading}>{openHealthcare ? 'Fasilitas publik' : 'Pilih fasilitas CourtSlot'}</Text>
    <Text style={styles.secondary}>Lihat slot fasilitas dari CourtSlot dan cek prakiraan lingkungan sebelum berkunjung.</Text>
    {openHealthcare && <CourtButton label="Referensi kesehatan (pratinjau)" onPress={openHealthcare} />}
    {!data ? <RequestStatus {...{ error, reload, signInAgain }} loading="Memuat fasilitas CourtSlot…" /> : <>
      {data.items.length === 0 && <Text style={styles.body}>Belum ada fasilitas publik di katalog CourtSlot.</Text>}
      {data.items.map(facility => <Pressable key={facility.id} accessibilityRole="button" accessibilityLabel={facility.name}
        onPress={() => selectFacility(facility.id)} style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}>
        <Text style={styles.title}>{facility.name}</Text>
        <Text style={styles.secondary}>{facilityMeta(facility)}</Text>
        <Text style={styles.secondary}>{facility.address}</Text>
      </Pressable>)}
      {data.hasMore && <Text style={styles.secondary}>Menampilkan 100 fasilitas pertama dari CourtSlot.</Text>}
      <CourtButton label="Muat ulang fasilitas" onPress={reload} />
    </>}
  </View>;
}

export function CourtFacilityDetail({ id, token, signInAgain, back, top, bottom, selectVisitSlot, independent }: SessionProps & {
  id: string; back: () => void; top: number; bottom: number; selectVisitSlot?: (slot: Slot) => void; independent?: boolean;
}) {
  const load = useCallback(() => getPublicFacility(token, id), [token, id]);
  const { data, error, reload } = useLoad(load);
  const [day, setDay] = useState(0);
  const range = courtSlotWindow(day);
  const styles = usePartnerStyles();
  const content = <>
    {!data ? <RequestStatus {...{ error, reload, signInAgain }} loading="Memuat detail fasilitas…" /> : <>
      {independent ? <Row title={facilityMeta(data)} subtitle={data.address} /> : <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>{data.name}</Text>
        <Text style={styles.body}>{facilityMeta(data)}</Text>
        <Text style={styles.secondary}>{data.address}</Text>
      </View>}
      <Text accessibilityRole="header" style={styles.title}>Ketersediaan slot</Text>
      <Text style={styles.secondary}>{disclaimer}</Text>
      <Text accessibilityLiveRegion="polite" style={styles.body}>{date.format(new Date(range.start))} · WIB</Text>
      <View style={styles.days}>
        <CourtButton label="Hari sebelumnya" disabled={day === 0} onPress={() => setDay(d => d - 1)} />
        <CourtButton label="Hari berikutnya" disabled={day === 13} onPress={() => setDay(d => d + 1)} />
      </View>
      <Slots key={range.start} facility={data} {...{ token, signInAgain, selectVisitSlot, independent }} start={range.start} end={range.end} />
    </>}
  </>;
  if (independent) return <Page title={data?.name ?? 'Public facility'} subtitle="CourtSlot · Public facility"
    back={back} backLabel="Kembali ke fasilitas publik">{content}</Page>;
  return <ScrollView contentContainerStyle={[styles.detail, { paddingTop: top + 16, paddingBottom: bottom + 24 }]}>
    <CourtButton label="Kembali ke fasilitas publik" onPress={back} />{content}
  </ScrollView>;
}

export function formatRange(start: string, end: string) {
  return `${time.format(new Date(start))}–${time.format(new Date(end))} WIB`;
}

function Slots({ facility, token, signInAgain, start, end, selectVisitSlot, independent }: SessionProps & {
  facility: PublicFacility; start: string; end: string; selectVisitSlot?: (slot: Slot) => void; independent?: boolean;
}) {
  const load = useCallback(() => getFacilitySlots(token, facility.id, { start, end }), [token, facility.id, start, end]);
  const { data, error, reload } = useLoad(load);
  const [selected, select] = useState<Slot>();
  const styles = usePartnerStyles();
  const [, setClock] = useState(0);
  useEffect(() => {
    if (!independent || !data) return;
    const tick = setInterval(() => setClock(count => count + 1), 15_000);
    return () => clearInterval(tick);
  }, [independent, data]);
  if (!data) return <RequestStatus {...{ error, reload, signInAgain }} loading="Memuat slot CourtSlot…" />;
  // The partner offers a timestamp, not a reservation guarantee. After 5 minutes request a new snapshot.
  const age = Date.now() - Date.parse(data.updatedAt);
  const stale = independent && (age > 300_000 || age < -60_000);
  return <View style={styles.group}>
    <Text style={styles.secondary}>CourtSlot · diperbarui {stamp.format(new Date(data.updatedAt))} WIB</Text>
    {stale && <Text accessibilityLiveRegion="polite" style={styles.body}>Ketersediaan belum terkonfirmasi. Muat ulang slot untuk memeriksa.</Text>}
    {data.slots.length === 0 && <Text accessibilityLiveRegion="polite" style={styles.body}>Tidak ada slot untuk tanggal ini.</Text>}
    {!facility.location && <Text style={styles.secondary}>CourtSlot belum menyediakan koordinat fasilitas. Prakiraan slot tidak dapat dicek.</Text>}
    {data.slots.map(slot => {
      const range = formatRange(slot.start, slot.end);
      const elapsed = Date.parse(slot.end) <= Date.now();
      const available = !elapsed && slot.status === 'available' && (!independent || facility.status === 'open');
      const check = stale ? 'Cek prakiraan untuk waktu ini' : 'Cek kondisi slot';
      return <View key={`${slot.unitId}:${slot.start}:${slot.end}`} style={styles.card}>
        <Text style={styles.title}>{range}</Text>
        {independent && <Text style={styles.secondary}>Unit · {slot.unitId}</Text>}
        <Text style={styles.body}>{elapsed ? 'Sudah lewat' : stale ? 'Status belum terkonfirmasi'
          : independent && facility.status === 'closed' ? 'Ditutup' : slotLabels[slot.status]}</Text>
        {available && !stale && slot.remaining !== null && <Text style={styles.secondary}>Sisa kapasitas: {slot.remaining}</Text>}
        {available && (selectVisitSlot
          ? <CourtButton label="Pilih slot kunjungan" accessibilityLabel={`Pilih slot kunjungan ${range}`} onPress={() => selectVisitSlot(slot)} />
          : facility.location && (slot === selected
            ? <SlotConditions {...{ token, signInAgain, slot }} point={facility.location} />
            : <CourtButton label={check} accessibilityLabel={`${check} ${range}${independent ? ` · ${slot.unitId}` : ''}`}
              onPress={() => select(slot)} />))}
      </View>;
    })}
    <CourtButton label="Muat ulang slot" onPress={() => { select(undefined); reload(); }} />
  </View>;
}

function SlotConditions({ token, signInAgain, slot, point }: SessionProps & {
  slot: Slot; point: NonNullable<PublicFacility['location']>;
}) {
  const load = useCallback(() => getSlotAssessment(token, point, slot), [token, point, slot]);
  const { data, error, reload } = useLoad(load);
  const styles = usePartnerStyles();
  return <View style={styles.group}>
    <Text accessibilityRole="header" style={styles.title}>Prakiraan AERIVA</Text>
    {!data ? <RequestStatus {...{ error, reload, signInAgain }} loading="Mengecek kondisi lingkungan slot…" /> : <>
      <AssessmentReadings data={data} partialMessage="Data prakiraan untuk slot ini belum lengkap." />
      <CourtButton label="Perbarui prakiraan slot" onPress={reload} />
    </>}
  </View>;
}

export function AssessmentReadings({ data, partialMessage = 'Data prakiraan belum lengkap.' }: {
  data: Awaited<ReturnType<typeof getSlotAssessment>>; partialMessage?: string;
}) {
  const styles = usePartnerStyles();
  return <>
    <Text style={styles.secondary}>Open-Meteo · dibuat {stamp.format(new Date(data.generatedAt))} WIB</Text>
    {(data.partial || data.periods.length === 0) && <Text style={styles.body}>{partialMessage}</Text>}
    {data.periods.map(period => <View key={period.start} style={styles.group}>
      <Text accessibilityLiveRegion="polite" style={styles.body}>{formatRange(period.start, period.end)} · {period.caution ?? 'Tingkat kewaspadaan belum tersedia'}</Text>
      {period.readings.map(reading => <Text key={reading.label} style={styles.secondary}>
        {readings[reading.label]}: {reading.value === null ? 'Tidak tersedia' : `${reading.value}${reading.unit ? ` ${reading.unit}` : ''}`}
      </Text>)}
    </View>)}
    <Text style={styles.secondary}>Prakiraan membantu perencanaan, bukan jaminan keamanan.</Text>
  </>;
}

const styles = StyleSheet.create({
  detail: { paddingHorizontal: 20, gap: 16 },
  group: { gap: 12, width: '100%' },
  card: { gap: 8, padding: 16, borderWidth: 1, borderColor: '#38383A', borderRadius: 20, backgroundColor: '#1C1C1E' },
  heading: { color: '#F5F5F7', fontFamily: 'SFProDisplay700', fontSize: 28 },
  title: { color: '#F5F5F7', fontFamily: 'SFProText600', fontSize: 17 },
  body: { color: '#F5F5F7', fontFamily: 'SFProText400', fontSize: 15 },
  secondary: { color: '#A1A1A6', fontFamily: 'SFProText400', fontSize: 14 },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center', padding: 10, borderRadius: 12, backgroundColor: '#38383A' },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});

function facilityKind(facility: PublicFacility) {
  return Object.hasOwn(facilityTypes, facility.type) ? facilityTypes[facility.type] : 'Fasilitas publik';
}

export const PartnerLight = createContext(false);
const lightStyles = {
  ...styles,
  ...StyleSheet.create({
    card: { gap: 8, padding: 11, borderRadius: 16, backgroundColor: colors.surface },
    title: { color: colors.ink, fontFamily: 'Inter_800ExtraBold', fontSize: 14 },
    body: { color: colors.ink, fontFamily: 'Inter_400Regular', fontSize: 14 },
    secondary: { color: colors.muted, fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  }),
};
export const usePartnerStyles = () => useContext(PartnerLight) ? lightStyles : styles;
