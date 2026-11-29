import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import OpenStreetMap from './OpenStreetMap';

type Entry = { id: number | string; title?: string; name?: string; location?: string | { lat: number; lon: number } | null; latitude?: number; longitude?: number; address?: string; starts_at?: string; description?: string; status?: string };
const base = (process.env.EXPO_PUBLIC_INTEGRATION_URL ?? '').replace(/\/$/, '');

export default function PartnerCatalog({ kind }: { kind: 'events' | 'places' }) {
  const [items, setItems] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<Entry | null>(null);
  useEffect(() => {
    if (!base || !/^https:\/\//i.test(base)) { setError('Layanan integrasi belum dikonfigurasi.'); return; }
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    setLoading(true); setError(''); setItems([]);
    void fetch(`${base}/api/${kind}`, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Layanan mitra belum tersedia.');
      const data: { items?: Entry[] } = await response.json();
      if (!Array.isArray(data.items)) throw new Error('Data mitra tidak valid.');
      if (active) setItems(data.items);
    }).catch(cause => { if (active) setError(cause instanceof Error && cause.name !== 'AbortError' ? cause.message : 'Koneksi terputus. Coba lagi.'); })
      .finally(() => { clearTimeout(timer); if (active) setLoading(false); });
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [kind, retry]);
  const text = { color: '#F5F5F7', fontSize: 14 } as const;
  return <View style={{ gap: 12, marginTop: 24 }}>
    <Text style={{ ...text, fontSize: 19, fontWeight: '600' }}>{kind === 'events' ? 'Kegiatan LocalLoop' : 'Fasilitas umum CourtSlot'}</Text>
    {kind === 'places' && <Text style={{ color: '#A1A1A6' }}>Fasilitas umum, bukan daftar fasilitas kesehatan.</Text>}
    {loading ? <ActivityIndicator color="#F5F5F7" /> : error ? <View><Text accessibilityLiveRegion="polite" style={{ color: '#A1A1A6' }}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setRetry(value => value + 1)}><Text style={{ color: '#50B6FF', paddingVertical: 12 }}>Coba lagi</Text></Pressable></View>
      : items.length === 0 ? <Text style={{ color: '#A1A1A6' }}>Belum ada data yang tersedia.</Text>
      : items.map(item => { const point = item.location && typeof item.location === 'object' ? item.location : { lat: item.latitude, lon: item.longitude }; return <View key={String(item.id)} style={{ padding: 16, borderRadius: 16, backgroundColor: '#1C1C1E', gap: 6 }}><Pressable accessibilityRole="button" onPress={() => setSelected(current => current?.id === item.id ? null : item)}><Text style={text}>{item.title ?? item.name ?? 'Tanpa nama'}</Text><Text style={{ color: '#A1A1A6' }}>{typeof item.location === 'string' ? item.location : item.address ?? 'Lokasi tidak tersedia'}</Text>{item.starts_at && <Text style={{ color: '#A1A1A6' }}>{new Date(item.starts_at).toLocaleString('id-ID')}</Text>}</Pressable>{selected?.id === item.id && <><Text style={{ color: '#D1D1D6' }}>{item.description ?? item.status ?? 'Tidak ada rincian tambahan pada daftar.'}</Text><OpenStreetMap lat={point.lat} lon={point.lon} /></>}</View>; })}
  </View>;
}
