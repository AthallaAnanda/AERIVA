# AERIVA: Dokumentasi Core API

Tugas 2 · II3160 Teknologi Sistem Terintegrasi

AERIVA menyediakan penilaian lingkungan dan rekomendasi waktu aktivitas luar ruang berdasarkan prakiraan kualitas udara, suhu, indeks UV, dan hujan. Hasil penilaian bersifat informatif dan bukan saran medis.

## Arsitektur

Pada konfigurasi publik, Cloudflare Tunnel meneruskan request HTTPS ke Nginx, lalu Nginx meneruskannya ke FastAPI pada STB. FastAPI mengambil data prakiraan dari Open-Meteo dan peringatan cuaca resmi dari BMKG. Data akun disimpan di SQLite pada volume Docker. Aturan penilaian dipisahkan dari pengambilan data dan penanganan request HTTP.

Core API dan gateway berjalan dalam container terpisah dengan batas memori masing-masing 256 MB dan 64 MB. Port `8082` pada gateway hanya dapat diakses melalui alamat loopback STB.

## Akses dan dokumentasi API

| Akses | Alamat |
| --- | --- |
| Gateway dari STB | `http://127.0.0.1:8082` |
| Hostname publik yang direncanakan | `https://aeriva.stei.site` (tunnel belum aktif) |
| Swagger UI | `/docs` |
| Spesifikasi OpenAPI 3.1 | `/openapi.json` |

Swagger dan OpenAPI dapat dibaca tanpa autentikasi. Untuk akses antarlayanan, minta satu API key per kelompok kepada penanggung jawab AERIVA melalui kanal privat atau kontak di API Registry. Kirim key dengan header `X-API-Key` dan simpan di server integrasi, bukan di URL, log, repositori, atau APK. Aplikasi AERIVA menggunakan `Authorization: Bearer <token>` setelah login. Akun uji dapat dibuat dengan data fiktif.

## Daftar endpoint

| HTTP method dan path | Akses | Fungsi |
| --- | --- | --- |
| `GET /api/v1/health` | Terbuka | Memeriksa status layanan, bukan ketersediaan prakiraan. |
| `GET /api/v1/environment/assessment` | API key atau JWT | Menampilkan penilaian per periode beserta nilai, satuan, dan sumber indikator. |
| `GET /api/v1/environment/recommendations` | API key atau JWT | Menyarankan periode aktivitas jika data cukup untuk diperbandingkan. |
| `GET /api/v1/environment/planning-data` | API key atau JWT | Menyediakan prakiraan per jam untuk perencanaan aktivitas. Peringatan resmi BMKG ditampilkan terpisah. |
| `POST /api/v1/auth/register` | Terbuka | Membuat akun dengan `name`, `email`, dan `password`. |
| `POST /api/v1/auth/login` | Terbuka | Menerbitkan JWT dengan masa berlaku satu jam. |
| `GET /api/v1/auth/me` | JWT | Menampilkan profil akun yang sedang digunakan. |

## Contoh request

Ketiga endpoint lingkungan menerima `lat` dan `lon` dalam koordinat WGS84 serta `start` dan `end` dalam ISO 8601 dengan zona waktu. Rentang bersifat inklusif di awal dan eksklusif di akhir. Gunakan waktu antara awal jam UTC saat ini dan akhir hari UTC kelima, dengan hari ini dihitung sebagai hari pertama.

```sh
curl --fail-with-body -G "$BASE_URL/api/v1/environment/assessment" \
  -H "X-API-Key: $AERIVA_API_KEY" \
  --data-urlencode 'lat=-6.9175' \
  --data-urlencode 'lon=107.6191' \
  --data-urlencode "start=$START" \
  --data-urlencode "end=$END"
```

Isi `BASE_URL` dengan URL gateway lokal jika pengujian dilakukan dari STB, atau dengan URL HTTPS setelah aktif. Isi `START` dan `END` dengan waktu awal dan akhir pengujian. Struktur response lengkap tersedia di Swagger UI. Nilai indikator `null` berarti data tidak tersedia.

## Contoh response

Tanggal pada contoh berikut hanya ilustrasi. Untuk request pengujian, pilih waktu dalam horizon prakiraan.

**`GET /api/v1/health` · `200 OK`**

```json
{"status":"ok","forecast_provider_configured":true}
```

**`GET /api/v1/environment/assessment` · `200 OK` dengan data parsial**

Contoh dipersingkat untuk menampilkan satu indikator yang tidak tersedia.

```json
{
  "location": {"lat": -6.9175, "lon": 107.6191},
  "timezone": "UTC",
  "generated_at": "2026-11-22T09:00:00Z",
  "data_status": "partial",
  "periods": [{
    "start": "2026-11-22T09:00:00Z",
    "end": "2026-11-22T10:00:00Z",
    "assessment_status": "insufficient_data",
    "caution_level": null,
    "indicators": [{
      "type": "us_aqi", "value": null, "unit": "index",
      "status": "unavailable", "source": null, "updated_at": null
    }]
  }]
}
```

**`GET /api/v1/environment/recommendations` · `200 OK` tanpa rekomendasi**

```json
{
  "location": {"lat": -6.9175, "lon": 107.6191},
  "window": {"start": "2026-11-22T09:00:00Z", "end": "2026-11-22T10:00:00Z"},
  "status": "insufficient_data",
  "recommended_period": null,
  "reasons": [],
  "message": "Perlu minimal dua periode dengan keempat indikator untuk membandingkan waktu.",
  "generated_at": "2026-11-22T09:00:00Z"
}
```

`planning-data` terutama digunakan oleh aplikasi AERIVA. `rain_mode: null` berarti prakiraan hujan tidak tersedia. `warning_status: "unavailable"` berarti sumber peringatan belum dapat diperiksa sepenuhnya, bukan berarti tidak ada peringatan resmi.

### Error response

| HTTP | Keterangan |
| --- | --- |
| `400` | Parameter atau request body tidak valid. |
| `401` | API key atau token tidak valid. |
| `422` | Periode di luar horizon prakiraan. |
| `429` | Rate limit tercapai. Tunggu sesuai jumlah detik pada header `Retry-After`. |
| `503` | Sumber data atau basis data tidak tersedia. |

Rate limit endpoint lingkungan adalah 60 request per menit per API key. Gateway juga menerapkan rate limit tambahan. Contoh error response:

```json
{"error":{"code":"INVALID_API_KEY","message":"Kirim X-API-Key yang valid."}}
```

Untuk akses antarlayanan, gunakan timeout total 10 detik. Ulangi `GET` paling banyak sekali saat terjadi gangguan sementara, selama masih dalam batas waktu. Jangan ulangi otomatis jika autentikasi atau input tidak valid.

## Deployment

Untuk deployment baru pada perangkat yang terhubung ke internet, salin `.env.example` ke `.env`. Isi `JWT_SECRET` dan `PARTNER_KEYS` dengan nilai yang unik sebelum menjalankan Docker Compose. Jangan commit `.env`.

```sh
docker compose up -d --build --wait
curl -fsS http://127.0.0.1:8082/api/v1/health
```

Untuk menjalankan kembali layanan pada STB yang sudah dikonfigurasi, gunakan image ARM64 lokal tanpa build atau pull ulang:

```sh
cd /opt/aeriva
docker compose -f compose.yaml -f compose.offline.yaml \
  up -d --no-build --pull never --wait --wait-timeout 65
curl -fsS http://127.0.0.1:8082/api/v1/health
```

Core dan gateway terakhir terverifikasi berjalan di STB. Akses prakiraan langsung dan HTTPS publik belum terverifikasi. Sebelum mengaktifkan tunnel, periksa koneksi keluar dan sinkronisasi waktu STB. Arahkan tunnel ke `http://gateway:80`; port database tidak perlu dibuka.
