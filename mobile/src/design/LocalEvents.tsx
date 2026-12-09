import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { getEventOutlook, getLocalEvent, getLocalEvents, getVisitPreview, referenceAreas } from '../ApiService';
import type { CourtSlot, LocalEvent } from '../ApiService';
import { localDay } from '../domain';
import { AssessmentReadings, CourtButton, formatRange, RequestStatus, styles, useLoad } from './CourtFacilities';

type PageProps = { token: string; signInAgain: () => void; back: () => void; top: number; bottom: number };
type Conditions = Awaited<ReturnType<typeof getEventOutlook>>['environment'];
const date = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
const day = (iso: string) => date.format(new Date(iso));
const eventTime = ({ time }: LocalEvent) => {
  if (!time) return 'Jadwal belum tersedia';
  const endDay = localDay(Date.parse(time.start)) !== localDay(Date.parse(time.end)) ? `–${day(time.end)}` : '';
  return `${day(time.start)}${endDay} · ${formatRange(time.start, time.end)}`;
};

function Page({ back, top, bottom, label, children }: Pick<PageProps, 'back' | 'top' | 'bottom'> & { label: string; children: ReactNode }) {
  return <ScrollView contentContainerStyle={[styles.detail, { paddingTop: top + 16, paddingBottom: bottom + 24 }]}>
    <CourtButton label={label} onPress={back} />
    {children}
  </ScrollView>;
}

export function LocalEvents({ token, signInAgain, select, ...page }: PageProps & { select: (id: number) => void }) {
  const load = useCallback(() => getLocalEvents(token), [token]);
  const { data, error, reload } = useLoad(load);
  return <Page {...page} label="Kembali ke Discover">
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
  </Page>;
}

export function LocalEventDetail({ id, token, signInAgain, planVisit, chooseArea, ...page }: PageProps & {
  id: number; planVisit: () => void; chooseArea: (pick: (area: string) => void) => void;
}) {
  const load = useCallback(() => getLocalEvent(token, id), [token, id]);
  const { data: event, error, reload } = useLoad(load);
  const [showOutlook, setShowOutlook] = useState(false);
  const [area, setArea] = useState('');
  const canCheck = event?.format === 'in_person' && event.time && Date.parse(event.time.end) > Date.now();
  return <Page {...page} label="Kembali ke acara LocalLoop">
    {!event ? <RequestStatus {...{ error, reload, signInAgain }} loading="Memuat detail acara…" /> : <>
      <View style={styles.card}>
        <Text style={styles.secondary}>LocalLoop{event.category ? ` · ${event.category}` : ''}</Text>
        <Text accessibilityRole="header" style={styles.heading}>{event.title}</Text>
        <Text style={styles.body}>{eventTime(event)}</Text>
        <Text style={styles.secondary}>{event.format === 'online' ? 'Acara online' : event.location || 'Lokasi belum tersedia'}</Text>
        {!!event.description && <Text style={styles.body}>{event.description}</Text>}
      </View>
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
        <CourtButton label="Buat rencana kunjungan" onPress={planVisit} />
      </> : <Text style={styles.secondary}>{event.format === 'online'
        ? 'Outlook lokasi dan rencana kunjungan tidak berlaku untuk acara online.'
        : 'Outlook dan rencana kunjungan memerlukan acara tatap muka dengan jadwal yang belum berakhir.'}</Text>}
    </>}
  </Page>;
}

function EventConditions({ token, id, signInAgain, area }: Pick<PageProps, 'token' | 'signInAgain'> & { id: number; area: string }) {
  const load = useCallback(() => getEventOutlook(token, id, area ? referenceAreas[area] : undefined), [token, id, area]);
  const { data, error, reload } = useLoad(load);
  return <View style={styles.group}>
    {!data ? <RequestStatus {...{ error, reload, signInAgain }} loading="Memeriksa kondisi lingkungan acara…" />
      : <><Environment result={data.environment} context="acara" /><CourtButton label="Muat ulang outlook acara" onPress={reload} /></>}
  </View>;
}

function Environment({ result, context }: { result: Conditions; context: 'acara' | 'slot' }) {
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
  const currentSlot = data?.availability.status === 'available' ? data.availability.data.slots.find(item =>
    item.unitId === slot.unitId && Date.parse(item.start) === Date.parse(slot.start) && Date.parse(item.end) === Date.parse(slot.end)) : undefined;
  return <Page {...page} label="Kembali ke pilihan slot">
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
  </Page>;
}
