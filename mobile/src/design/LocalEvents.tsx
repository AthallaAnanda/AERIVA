import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { Image, ScrollView, Text, View } from 'react-native';
import { getEventOutlook, getLocalEvent, getLocalEvents, getVisitPreview, referenceAreas } from '../ApiService';
import type { CourtSlot, LocalEvent } from '../ApiService';
import { localDay } from '../domain';
import { Button, Field, Note, Page, Row } from '../pivot/PivotUI';
import { AssessmentReadings, CourtButton, formatRange, RequestStatus, usePartnerStyles, useLoad } from './CourtFacilities';

type PageProps = { token: string; signInAgain: () => void; back: () => void; top: number; bottom: number };
type Conditions = Awaited<ReturnType<typeof getEventOutlook>>['environment'];
const date = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
const day = (iso: string) => date.format(new Date(iso));
const eventTime = ({ time }: LocalEvent) => {
  if (!time) return 'Jadwal belum tersedia';
  const endDay = localDay(Date.parse(time.start)) !== localDay(Date.parse(time.end)) ? `–${day(time.end)}` : '';
  return `${day(time.start)}${endDay} · ${formatRange(time.start, time.end)}`;
};

function LegacyPage({ back, top, bottom, label, children }: Pick<PageProps, 'back' | 'top' | 'bottom'> & { label: string; children: ReactNode }) {
  const styles = usePartnerStyles();
  return <ScrollView contentContainerStyle={[styles.detail, { paddingTop: top + 16, paddingBottom: bottom + 24 }]}>
    <CourtButton label={label} onPress={back} />
    {children}
  </ScrollView>;
}

export function LocalEvents({ token, signInAgain, select, independent, ...page }: PageProps & {
  select: (id: number) => void; independent?: boolean;
}) {
  const load = useCallback(() => getLocalEvents(token), [token]);
  const { data, error, reload } = useLoad(load);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const styles = usePartnerStyles();
  const term = query.toLowerCase().trim();
  const categories = [...new Set(data?.flatMap(event => event.category ? [event.category] : []) ?? [])].sort();
  const matches = data?.filter(event => (!category || category === event.category) &&
    [event.title, event.category, event.location].some(value => value.toLowerCase().includes(term)));
  if (independent) return <Page title="Races & events" subtitle="LocalLoop · Public events" back={page.back} backLabel="Kembali ke Explore">
    <Field label="Search events" value={query} onChangeText={setQuery} />
    {!data ? <RequestStatus {...{ error, reload, signInAgain }} loading="Memuat acara LocalLoop…" /> : <>
      {!!categories.length && <View accessibilityRole="radiogroup" accessibilityLabel="Event category" style={styles.group}>
        <Row title="All" selected={!category} onPress={() => setCategory('')} />
        {categories.map(value => <Row key={value} title={value} selected={category === value} onPress={() => setCategory(value)} />)}
      </View>}
      {matches?.map(event => <Row key={event.id} title={event.title} accessibilityLabel={`Lihat acara ${event.title}`}
        subtitle={[event.category, eventTime(event), event.location].filter(Boolean).join(' · ')} onPress={() => select(event.id)} />)}
      {!matches?.length && <Note>{data.length ? 'No matches. Change the search or category.' : 'Belum ada acara publik di LocalLoop.'}</Note>}
      <CourtButton label="Muat ulang acara" onPress={reload} />
    </>}
  </Page>;
  return <LegacyPage {...page} label="Kembali ke Discover">
    <Text accessibilityRole="header" style={styles.heading}>Acara LocalLoop</Text>
    <Text style={styles.secondary}>Cari acara publik dan cek prakiraan AERIVA sebelum berangkat.</Text>
    {!data ? <RequestStatus {...{ error, reload, signInAgain }} loading="Memuat acara LocalLoop…" /> : <>
      {!data.length && <Text style={styles.body}>Belum ada acara publik di LocalLoop.</Text>}
      {data.map(event => <View key={event.id} style={styles.card}>
        <Text style={styles.title}>{event.title}</Text>
        <Text style={styles.secondary}>{eventTime(event)}</Text>
        <CourtButton label="Lihat detail acara" accessibilityLabel={`Lihat acara ${event.title}`} onPress={() => select(event.id)} />
      </View>)}
      <CourtButton label="Muat ulang acara" onPress={reload} />
    </>}
  </LegacyPage>;
}

export function LocalEventDetail({ id, token, signInAgain, planVisit, chooseArea, target, independent, ...page }: PageProps & {
  id: number; planVisit?: () => void; chooseArea: (pick: (area: string) => void) => void; independent?: boolean;
  target?: { saved: boolean; toggle: (event: LocalEvent) => void; error?: string };
}) {
  const load = useCallback(() => getLocalEvent(token, id), [token, id]);
  const { data: event, error, reload } = useLoad(load);
  const [showOutlook, setShowOutlook] = useState(false);
  const [area, setArea] = useState('');
  const styles = usePartnerStyles();
  const canCheck = event?.format === 'in_person' && event.time && Date.parse(event.time.end) > Date.now();
  const content = <>
    {!event ? <RequestStatus {...{ error, reload, signInAgain }} loading="Memuat detail acara…" /> : <>
      {independent ? <>
        {!!event.posterUrl && <Image source={{ uri: event.posterUrl }} resizeMode="cover"
          style={{ width: '100%', height: 184, borderRadius: 16, backgroundColor: '#ECECE7' }} />}
        <Row title="Organizer schedule" subtitle={`${eventTime(event)} · ${event.format === 'online' ? 'Acara online' : event.location || 'Lokasi belum tersedia'}`} />
        {!!event.description && <Note>{event.description}</Note>}
      </> : <View style={styles.card}>
        <Text style={styles.secondary}>LocalLoop{event.category ? ` · ${event.category}` : ''}</Text>
        <Text accessibilityRole="header" style={styles.heading}>{event.title}</Text>
        <Text style={styles.body}>{eventTime(event)}</Text>
        <Text style={styles.secondary}>{event.format === 'online' ? 'Acara online' : event.location || 'Lokasi belum tersedia'}</Text>
        {!!event.description && <Text style={styles.body}>{event.description}</Text>}
      </View>}
      {target && (target.saved || (event.time && Date.parse(event.time.end) > Date.now())) && <>
        <Button secondary={target.saved} onPress={() => target.toggle(event)}>
          {target.saved ? 'Hapus dari kalender latihan' : 'Simpan ke kalender latihan'}
        </Button>
        <Note>Bukan pendaftaran acara. Target tersimpan hanya di perangkat ini.</Note>
        {!!target.error && <Text accessibilityRole="alert" style={styles.body}>{target.error}</Text>}
      </>}
      {canCheck ? <>
        {!showOutlook ? <CourtButton label="Lihat outlook lingkungan" onPress={() => setShowOutlook(true)} /> : <>
          <Text accessibilityRole="header" style={styles.title}>Outlook acara · AERIVA</Text>
          {!event.point && !area
            ? <Text style={styles.body}>LocalLoop belum menyediakan koordinat acara. Pilih distrik untuk melihat estimasi; lokasi tidak ditentukan otomatis.</Text>
            : <>
              <Text style={styles.secondary}>{area ? `Estimasi distrik: ${area}` : 'Menggunakan koordinat acara dari LocalLoop.'}</Text>
              <EventConditions key={area} {...{ id, token, signInAgain, area }} />
            </>}
          <CourtButton label={area ? 'Ganti distrik outlook' : 'Pilih distrik outlook'}
            onPress={() => chooseArea(setArea)} />
          {event.point && !!area && <CourtButton label="Gunakan koordinat acara" onPress={() => setArea('')} />}
        </>}
        {planVisit && <CourtButton label="Buat rencana kunjungan" onPress={planVisit} />}
      </> : <Text style={styles.secondary}>{event.format === 'online'
        ? 'Outlook lokasi dan rencana kunjungan tidak berlaku untuk acara online.'
        : 'Outlook dan rencana kunjungan memerlukan acara tatap muka dengan jadwal yang belum berakhir.'}</Text>}
    </>}
  </>;
  if (independent) return <Page title={event?.title ?? 'Public event'} subtitle={`LocalLoop${event?.category ? ` · ${event.category}` : ''}`}
    back={page.back} backLabel="Kembali ke acara LocalLoop">{content}</Page>;
  return <LegacyPage {...page} label="Kembali ke acara LocalLoop">{content}</LegacyPage>;
}

function EventConditions({ token, id, signInAgain, area }: Pick<PageProps, 'token' | 'signInAgain'> & { id: number; area: string }) {
  const load = useCallback(() => getEventOutlook(token, id, area ? referenceAreas[area] : undefined), [token, id, area]);
  const { data, error, reload } = useLoad(load);
  const styles = usePartnerStyles();
  return <View style={styles.group}>
    {!data ? <RequestStatus {...{ error, reload, signInAgain }} loading="Memeriksa kondisi lingkungan acara…" />
      : <><Environment result={data.environment} context="acara" /><CourtButton label="Muat ulang outlook acara" onPress={reload} /></>}
  </View>;
}

function Environment({ result, context }: { result: Conditions; context: 'acara' | 'slot' }) {
  const styles = usePartnerStyles();
  if (result.status === 'available') return <AssessmentReadings data={result.data} />;
  const text = result.status === 'location_required'
    ? context === 'acara' ? 'Koordinat acara belum tersedia.' : 'CourtSlot belum menyediakan koordinat fasilitas.'
    : result.status === 'time_required' ? 'Prakiraan membutuhkan rentang waktu yang valid.'
    : result.status === 'not_applicable' ? 'Prakiraan lokasi tidak berlaku.'
    : result.httpStatus === 422 ? `Waktu ${context} berada di luar cakupan prakiraan AERIVA.`
    : result.httpStatus === 429 ? 'Prakiraan sedang dibatasi. Coba lagi nanti.' : 'Prakiraan AERIVA belum bisa diakses.';
  return <Text style={styles.body}>{text}</Text>;
}

export function VisitPreview({ token, signInAgain, eventId, facilityId, slot, ...page }: PageProps & {
  eventId: number; facilityId: string; slot: CourtSlot;
}) {
  const load = useCallback(() => getVisitPreview(token, eventId, facilityId, slot), [token, eventId, facilityId, slot]);
  const { data, error, reload } = useLoad(load);
  const styles = usePartnerStyles();
  const currentSlot = data?.availability.status === 'available' ? data.availability.data.slots.find(item =>
    item.unitId === slot.unitId && Date.parse(item.start) === Date.parse(slot.start) && Date.parse(item.end) === Date.parse(slot.end)) : undefined;
  return <LegacyPage {...page} label="Kembali ke pilihan slot">
    <Text accessibilityRole="header" style={styles.heading}>Rencana kunjungan</Text>
    <Text style={styles.secondary}>Pratinjau saja. Tidak mendaftarkan acara atau memesan fasilitas.</Text>
    {!data ? <RequestStatus {...{ error, reload, signInAgain }} loading="Memuat rencana kunjungan…" /> : <>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>Acara · LocalLoop</Text>
        {data.event.status === 'available' ? <>
          <Text style={styles.body}>{data.event.data.title}</Text>
          <Text style={styles.secondary}>{eventTime(data.event.data)}</Text>
        </> : <Text style={styles.body}>Acara LocalLoop belum bisa dimuat.</Text>}
      </View>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>Fasilitas dan slot · CourtSlot</Text>
        <Text style={styles.body}>{data.facility.status === 'available' ? data.facility.data.name : 'Detail fasilitas belum bisa dimuat.'}</Text>
        <Text style={styles.secondary}>{day(slot.start)} · {formatRange(slot.start, slot.end)}</Text>
        <Text style={styles.body}>{data.availability.status !== 'available' ? 'Ketersediaan slot belum bisa diperiksa.'
          : !currentSlot ? 'Slot terpilih tidak muncul lagi. Pilih slot lain atau periksa kembali.'
          : currentSlot.status === 'available' && Date.parse(slot.end) > Date.now() ? 'Slot terpilih tersedia. Bukan konfirmasi reservasi.'
          : 'Slot terpilih sudah tidak tersedia.'}</Text>
      </View>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>Prakiraan slot · AERIVA</Text>
        <Text style={styles.secondary}>Untuk waktu dan lokasi fasilitas, bukan lokasi acara.</Text>
        <Environment result={data.environment} context="slot" />
      </View>
      <CourtButton label="Perbarui rencana kunjungan" onPress={reload} />
    </>}
  </LegacyPage>;
}
