import { useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { BookOpen, MapPin } from 'lucide-react-native';
import type { City } from './domain';
import { Choice, Field, Message, Row } from './Controls';
import { Action, Brand, color, Page, Title, ui } from './ui';

const categories = ['Semua', 'Rumah sakit', 'Klinik', 'Puskesmas', 'Apotek'];
// Real place names for route testing; this directory is not live or exhaustive.
const facilities: Record<City, { name: string; type: string; area: string }[]> = {
  Bandung: [
    { name: 'RSUP Dr. Hasan Sadikin', type: 'Rumah sakit', area: 'Jl. Pasteur, Bandung' },
    { name: 'Klinik Pratama UPT Layanan Kesehatan ITB', type: 'Klinik', area: 'Jl. Ganesha, Bandung' },
    { name: 'Puskesmas Dago', type: 'Puskesmas', area: 'Coblong, Bandung' },
    { name: 'Apotek Kimia Farma Dago', type: 'Apotek', area: 'Jl. Ir. H. Juanda, Bandung' },
  ],
  Jakarta: [
    { name: 'RSUP Nasional Dr. Cipto Mangunkusumo', type: 'Rumah sakit', area: 'Jl. Diponegoro, Jakarta Pusat' },
    { name: 'Puskesmas Menteng', type: 'Puskesmas', area: 'Menteng, Jakarta Pusat' },
  ],
  Yogyakarta: [
    { name: 'RSUP Dr. Sardjito', type: 'Rumah sakit', area: 'Jl. Kesehatan, Sleman' },
    { name: 'Puskesmas Gondokusuman I', type: 'Puskesmas', area: 'Gondokusuman, Yogyakarta' },
  ],
  Surabaya: [],
};
const articles = [
  { topic: 'Kualitas udara', title: 'Cara membaca indeks kualitas udara', body: 'US AQI merangkum kualitas udara dalam satu indeks. Semakin tinggi angkanya, semakin besar tingkat perhatian. Periksa juga waktu pembaruan dan sumbernya saat membandingkan lokasi.', source: 'AirNow', url: 'https://www.airnow.gov/aqi/aqi-basics/' },
  { topic: 'Panas', title: 'Persiapan beraktivitas saat cuaca panas', body: 'Perhatikan suhu dan kelembapan sebelum keluar. Pertimbangkan waktu yang lebih sejuk, tempat teduh untuk beristirahat, dan air minum.', source: 'CDC', url: 'https://www.cdc.gov/heat-health/prevention/index.html' },
  { topic: 'UV', title: 'Apa arti indeks UV?', body: 'Indeks UV menggambarkan intensitas radiasi ultraviolet. Pertimbangkan perlindungan seperti tempat teduh, pakaian pelindung, dan topi ketika indeks meningkat.', source: 'WHO', url: 'https://www.who.int/news-room/questions-and-answers/item/radiation-the-ultraviolet-(uv)-index' },
  { topic: 'Aktivitas luar ruang', title: 'Persiapan sebelum beraktivitas di luar', body: 'Periksa prakiraan untuk jam yang direncanakan, bukan hanya ringkasan harian. Siapkan alternatif waktu atau tempat bila kondisi berubah.', source: 'BMKG', url: 'https://www.bmkg.go.id/cuaca' },
  { topic: 'Kebiasaan harian', title: 'Membangun kebiasaan bergerak', body: 'Pilih aktivitas yang disukai dan tetapkan waktu yang realistis. Jalan kaki, bersepeda, bermain, dan pekerjaan sehari-hari semuanya dapat melibatkan gerak.', source: 'WHO', url: 'https://www.who.int/news-room/fact-sheets/detail/physical-activity' },
];

export function Explore({ city, education = false }: { city: City; education?: boolean }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('Semua');
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const facility = facilities[city].find(row => row.name === selected);
  const article = articles.find(row => row.title === selected);
  const selectedItem = education ? article : facility;
  const search = query.trim().toLowerCase();
  const items = education
    ? articles.filter(row => (filter === 'Semua' || row.topic === filter) && row.title.toLowerCase().includes(search)).map(row => ({ title: row.title, subtitle: row.topic }))
    : facilities[city].filter(row => (filter === 'Semua' || row.type === filter) && row.name.toLowerCase().includes(search)).map(row => ({ title: row.name, subtitle: `${row.type} · ${row.area}` }));
  const open = (url: string) => { setError(''); void Linking.openURL(url).catch(() => setError('Tautan belum bisa dibuka. Coba lagi.')); };
  return <Page top backgroundColor={color.white}>
    <Brand />
    {selectedItem ? <>
      <Action label={education ? 'Kembali ke artikel' : 'Kembali ke daftar faskes'} secondary onPress={() => { setSelected(''); setError(''); }} />
      {education && article && <>
        <Title title={article.title} label={article.topic} />
        <View style={[ui.card, { backgroundColor: color.lilac }]}><BookOpen color={color.accent} /><Message>{article.body}</Message></View>
        <Message>Informasi umum, bukan diagnosis atau saran medis.</Message>
        <Action label={`Baca sumber ${article.source}`} onPress={() => open(article.url)} />
      </>}
      {!education && facility && <>
        <Title title={facility.name} label={facility.type} />
        <View style={[ui.card, { backgroundColor: color.peach }]}><MapPin color={color.accent} /><Text style={ui.heading}>{facility.area}</Text><Message>Jarak, kontak, dan jam layanan belum diverifikasi.</Message></View>
        <Action label="Buka petunjuk arah" onPress={() => open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${facility.name}, ${city}`)}`)} />
      </>}
      {Boolean(error) && <Message error>{error}</Message>}
    </> : <>
      <Title title={education ? 'Discover' : 'Facilities'} description={education ? 'Baca tentang udara, panas, dan aktivitas luar ruang.' : `Direktori untuk ${city}. Konfirmasi informasi sebelum berkunjung.`} />
      <Field label={education ? 'Cari judul artikel' : 'Cari nama faskes'} value={query} onChangeText={setQuery} placeholder={education ? 'Misalnya indeks UV' : 'Misalnya puskesmas'} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {(education ? ['Semua', ...articles.map(row => row.topic)] : categories).map(name =>
          <Pressable key={name} accessibilityRole="radio" accessibilityState={{ checked: name === filter }} onPress={() => setFilter(name)} style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 24, backgroundColor: name === filter ? color.accent : color.pale }}>
            <Text style={{ color: name === filter ? color.bg : color.ink, fontWeight: '600' }}>{name}</Text>
          </Pressable>)}
      </ScrollView>
      {items.length ? <View style={{ gap: 8 }}>{items.map(item => <Row key={item.title} title={item.title} description={item.subtitle} onPress={() => setSelected(item.title)} />)}</View>
        : <><Message>Tidak ada hasil untuk pencarian ini.</Message><Action label="Hapus filter" onPress={() => { setQuery(''); setFilter('Semua'); }} secondary /></>}
    </>}
  </Page>;
}
