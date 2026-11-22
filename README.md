# AERIVA Core API — Tugas 2

Microservice penilaian lingkungan dan rekomendasi waktu aktivitas. Disiapkan untuk STB dengan FastAPI, SQLite, Nginx, dan Cloudflare Tunnel. Hostname target K02: `https://aeriva.stei.site` (cek API Registry sebelum memakai).

## Batas DDD

| Konteks | Implementasi |
| --- | --- |
| Penilaian Lingkungan dan Rekomendasi (core) | `app/environment.py`: GeoPoint, ForecastPeriod, IndicatorReading, PeriodAssessment, CautionLevel dan ActivityTimeRecommendation. Aturan domain tidak mengakses HTTP atau database. |
| Prakiraan Lingkungan (supporting) | `app/forecast.py`: penerjemah Open-Meteo Weather dan Air Quality, penyelarasan ke jam UTC, sumber per indikator, dan cache maksimal 5 menit. `updated_at` adalah waktu pengambilan sumber, bukan waktu penerbitan model prakiraan. |
| Peringatan resmi dan snapshot perencanaan | `app/bmkg.py` membaca RSS/CAP BMKG, mencocokkan koordinat dengan poligon peringatan, dan berbagi cache sumber 2 menit. `app/planning.py` menerbitkan level per indikator tanpa profil. |
| Perencanaan Aktivitas (core, perangkat) | `mobile-rules/activity-planning.mjs`: aturan F-18/F-19, Best Time, checklist, dan reset centang harian. Modul JavaScript murni untuk dihubungkan ke Expo; belum berupa layar atau penyimpanan perangkat. |
| Identitas dan Akun (generic) | SQLite, Argon2id, JWT 1 jam, API key terpisah per mitra. Token akun tidak dibagikan antarservice. |
| Preferensi, edukasi, dan fasilitas kesehatan | Personalisasi tetap di perangkat sesuai makalah. Edukasi, pencarian faskes, geocoding, dan pencatatan aktivitas tidak masuk Core Tugas 2. Fasilitas CourtSlot bukan faskes. |

`HTTPS → Cloudflare Tunnel → gateway Nginx → core FastAPI → SQLite / Open-Meteo`. Aplikasi integrasi dan API key keluar tidak ditempatkan di stack STB.

## Aturan penilaian MVP

Tiap indikator memakai empat tingkat (0–3). Tabel menunjukkan titik awal bagi Moderate, Caution, dan High Caution.

| Indikator | Moderate | Caution | High Caution | Dasar |
| --- | ---: | ---: | ---: | --- |
| US AQI | 51 | 101 | 151 | [EPA AirNow](https://www.airnow.gov/aqi/aqi-basics/); semua kategori di atas 150 digabung |
| UV index | 3 | 6 | 8 | [BMKG](https://kalbar.bmkg.go.id/?page=indeks-sinar-ultraviolet); kategori sangat tinggi dan ekstrem digabung |
| Suhu terasa (°C) | 27 | 32 | 39 | Ambang demonstrasi perencanaan, bukan ambang resmi heat index |
| Probabilitas hujan (%) | 20 | 50 | 80 | Ambang demonstrasi untuk perencanaan; bukan peringatan BMKG |

Keempat indikator wajib ada untuk memberi tingkat keseluruhan (nilai terburuk); suhu udara biasa bersifat informatif. Rekomendasi butuh minimal dua periode lengkap. Urutan pilihan: minimalkan tingkat terburuk, lalu jumlah tingkat empat indikator, lalu pilih waktu paling awal. Periode parsial tetap ditampilkan tetapi tidak ikut diperingkat. Bila tidak ada satu pun indikator, respons `503`. Ambang demo perlu divalidasi bersama tim sebelum hasil dipakai di luar demo; tidak untuk diagnosis atau jaminan keamanan.

## Jalankan dan deploy

1. Di laptop atau STB dengan Docker Engine + Compose v2, jalankan dari folder ini:

   ```sh
   umask 077
   cp -n .env.example .env
   openssl rand -hex 32
   docker compose version
   ```

2. Isi `JWT_SECRET` di `.env` dengan nilai baru. Jalankan `openssl rand -hex 32` terpisah untuk LocalLoop dan CourtSlot, lalu isi `PARTNER_KEYS` sebagai objek JSON dengan nama mitra sebagai key objek. Bagikan hanya nilai milik mitra itu melalui kanal privat. Untuk mencabut atau mengganti key, ubah `.env` lalu buat ulang core.

   ```sh
   docker compose up -d --build --wait
   curl -fsS http://127.0.0.1:8082/api/v1/health
   ```

3. Di STB, cek `uname -m`, ruang disk, dan `free -h`. Untuk perangkat ARM gunakan OS/manifest yang sesuai (target utama `linux/arm64`). Cek image Python, Nginx dan cloudflared sebelum deploy; jangan mengandalkan emulasi di STB. Hanya loopback port 8082 untuk uji lokal; jangan buka port router/database.
4. Daftarkan hostname aktual dan buat tunnel Cloudflare milik kelompok. Atur **Public Hostname → HTTP `gateway:80`**, isi `TUNNEL_TOKEN` di `.env`, lalu jalankan:

   ```sh
   docker compose --profile public up -d --build --wait
   docker compose --profile public ps
   docker compose logs --tail=30 tunnel
   curl -fsS "https://${PUBLIC_HOST}/api/v1/health"
   ```

   `PUBLIC_HOST` adalah hostname dari Registry. Uji dari jaringan lain, cek `/docs` dan satu request partner yang terautentikasi. Isi URL, dokumentasi, dan kontak tim di Registry; jangan masukkan key atau kata sandi publik. Health memeriksa core/SQLite dan konfigurasi adapter, bukan ketersediaan prakiraan tiap lokasi. Pantau `docker stats` dan `free -h`.

## Endpoint dan akses

| Method dan path | Akses | Hasil |
| --- | --- | --- |
| `GET /api/v1/health` (alias `/api/health`) | Tanpa key | Status dan konfigurasi penyedia |
| `GET /api/v1/environment/assessment` | API key mitra atau JWT akun AERIVA | Penilaian per periode; indikator yang hilang bernilai `null` |
| `GET /api/v1/environment/recommendations` | API key mitra atau JWT akun AERIVA | Periode alternatif dan alasan, atau `insufficient_data` |
| `GET /api/v1/environment/planning-data` | JWT akun AERIVA atau API key mitra | Snapshot netral untuk Rain Outlook, Activity Score, Commute dan Gear Up; tidak mengubah kontrak lama |
| `POST /api/v1/auth/register` | Tanpa key | Terima `name`, `email`, `password` (12–128 karakter) dan balas `201` |
| `POST /api/v1/auth/login` | Tanpa key | Terima `email`, `password`; balas JWT |
| `GET /api/v1/auth/me` | JWT akun | Akun saat ini |
| `GET /docs`, `GET /openapi.json` | Tanpa key | Swagger UI dan kontrak runtime |

Contoh request: set `BASE_URL` (lokal atau hostname HTTPS), `AERIVA_API_KEY`, serta `START` dan `END` ISO 8601 berzona. Pilih rentang dari jam UTC saat ini sampai akhir hari UTC ke-5, termasuk hari ini. Kedua endpoint lingkungan memakai parameter yang sama.

```sh
curl -fsS -G "$BASE_URL/api/v1/environment/assessment" \
  -H "X-API-Key: $AERIVA_API_KEY" \
  --data-urlencode 'lat=-6.9175' --data-urlencode 'lon=107.6191' \
  --data-urlencode "start=$START" --data-urlencode "end=$END"
```

Error berbentuk `{"error":{"code":"…","message":"…"}}`: `400` input invalid, `401` key/token invalid, `422` di luar horizon, `429` melebihi 60 request/menit per API key (`Retry-After`), `503` sumber tidak tersedia. Nginx menambah limit global dan limit login/registrasi. Untuk akun uji, registrasikan identitas fiktif lewat Swagger dan serahkan akses secara privat. Jangan masukkan data pribadi asli; hapus JWT di perangkat saat logout.

## PRD v0.4: Rain & Commute, Activity Score dan Gear Up

Ganti suffix contoh request menjadi `/api/v1/environment/planning-data` dengan query yang sama. Endpoint baru mengembalikan:

- `periods`: blok jam UTC utuh yang beririsan dengan rentang. `levels` membawa `air`, `heat`, `uv`, dan `rain` (`0`–`3` atau `null`). `indicators` menambah kelembapan, kode cuaca WMO, PM2.5 model (bukan pengukuran stasiun), serta akumulasi hujan cair dalam `mm` (`rain + showers` dari Open-Meteo). Tiap indikator tetap membawa sumber dan waktu pengambilan data.
- `rain_mode: "B"` dan `resolution_minutes: 60` jika prakiraan hujan per jam tersedia pada setidaknya satu blok; `rain_mode: null` berarti tidak tersedia. Tidak ada resolusi hasil interpolasi, Mode A, atau Mode C pada implementasi ini.
- `warnings`: peringatan hujan resmi [BMKG CAP](https://data.bmkg.go.id/peringatan-dini-cuaca) yang cocok poligon lokasi dan waktunya, dengan atribusi, waktu terbit, dan masa berlaku. `warning_status: "unavailable"` berarti feed atau sebagian detail gagal diverifikasi; **bukan** berarti tidak ada peringatan. Feed resmi ini tidak dianggap prakiraan menit-per-menit.

MVP Mode B memakai titik awal `1/5/10 mm per jam` mengikuti [SE BMKG No. SE.3/DM/XII/2024](https://jdih.bmkg.go.id/storage/common/dokumen/2024sedmbmkg003.pdf); hujan lebat dan di atasnya digabung di level 3. Pelabelan level 0 berarti tidak ada hujan signifikan **menurut ambang produk**, bukan jaminan kering. Probabilitas hujan adalah indikator terpisah. Akumulasi dan probabilitas yang dilaporkan pada ujung jam dipetakan ke jam sebelumnya pada `planning-data`; kontrak lama tidak diubah. Validasi ambang panas, bobot skor, cakupan dan lisensi sumber sebelum rilis publik.

Expo dapat memakai modul lokal seperti contoh berikut setelah memuat snapshot dengan JWT. Jangan kirim pilihan sensitivitas atau waktu commute biasa ke endpoint. `now`, `start`, `end`, dan `usual` memakai ISO 8601 berzona; buat window pergi dan pulang terpisah berdasarkan zona waktu lokasi.

```js
import {bestTime, commuteWindow, rainOutlook} from "./mobile-rules/activity-planning.mjs";

const rain = rainOutlook(snapshot, now);
const pergi = commuteWindow(snapshot, jendelaPergi, {now, sensitivities: ["heat"]});
const pulang = commuteWindow(snapshot, jendelaPulang, {now});
const opsiJogging = bestTime(snapshot, jendelaOlahraga, {now, activity: "running"});
```

Aturan pilot: bobot sensitivitas dibatasi maksimum 3; angka tampilan ikut dibatasi bila faktor terburuk mewajibkan label lebih waspada (angka awal tetap tersedia untuk penjelasan). Satu pembacaan hilang menghasilkan skor parsial; dua atau lebih tidak menghasilkan skor. Pemilihan waktu butuh minimal dua blok lengkap. Commute mengutamakan level hujan dan memakai selisih awal 10 poin jika level sama. Peringatan hanya menaikkan level hujan dalam **perencanaan** untuk blok yang beririsan, tidak menimpa Rain Outlook atau respons mitra. Editor preferensi, cache offline, layar, dan penyimpanan checklist perlu dipasang di proyek Expo; Widget, Notifikasi, dan Journal/Exposure/Comfort masih di luar implementasi ini.

## Integrasi dengan LocalLoop dan CourtSlot

[Kontrak lintas tim](https://github.com/kaytarechiam/AERIVA/blob/develop/docs/AERIVA_Rancangan_API_Integrasi_Tugas2.md) digunakan untuk bentuk API AERIVA/CourtSlot. Untuk LocalLoop, panduan `partner-catalog.md` mengoreksi path detail yang tercantum di katalog draft: `GET /api/public/events/{event_id}`. Daftar: `GET /api/public/events`. Pakai koordinat event hanya jika tersedia berpasangan; lokasi teks tidak cukup. LocalLoop bisa memakai assessment untuk acara fisik; CourtSlot bisa memakai assessment pada koordinat fasilitas dan periode slot. Cuaca tidak mengubah acara maupun reservasi.

`integration/preview.py` adalah contoh read-only **di luar STB**. Siapkan `LOCALLOOP_BASE_URL`, `COURTSLOT_BASE_URL`, `AERIVA_BASE_URL` (hostname HTTPS) dan masing-masing `*_API_KEY` yang diperoleh dari pemilik API. Contoh: `python integration/preview.py 7 fac-demo-01`, dengan ID event publik dan fasilitas yang benar. Opsional `--start`, `--end` dan `--lat`, `--lon` sebagai pilihan eksplisit pengguna. Hasil menampilkan status tiap sumber, bukan konfirmasi reservasi. Budget total 10 detik, paling banyak satu retry untuk gangguan sementara; `429` mengembalikan `retry_after` tanpa menunggu. CLI sekali jalan tidak menyimpan cache antareksekusi. URL/key LocalLoop dan integrasi live perlu dibuktikan bersama tim.

## Uji dan backup

```sh
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
node --test mobile-rules/*.test.mjs
```

Untuk backup online tanpa menyalin file WAL langsung:

```sh
umask 077
mkdir -p backups
docker compose exec -T core python -c \
  'from app.platform import Database; Database("/data/service.sqlite").backup("/tmp/backup.sqlite")'
docker compose cp core:/tmp/backup.sqlite "backups/aeriva-$(date +%F).sqlite"
docker compose exec -T core rm /tmp/backup.sqlite
```

Simpan backup secara privat. Saat memperbarui stack, jangan hapus volume `data`.
