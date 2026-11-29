# AERIVA: Dokumentasi Core API

Tugas 2 · II3160 Teknologi Sistem Terintegrasi

AERIVA menyediakan penilaian lingkungan dan rekomendasi waktu aktivitas luar ruang berdasarkan prakiraan kualitas udara, suhu, indeks UV, dan hujan. Hasil penilaian bersifat informatif dan bukan saran medis.

## Arsitektur

Cloudflare Tunnel menerima request HTTPS publik. Connector `cloudflared` yang berjalan sebagai service systemd di STB meneruskan request ke CasaOS Gateway pada `localhost:80`. Route AERIVA di CasaOS meneruskan `/api/v1/`, `/docs`, dan `/openapi.json` ke Nginx di `127.0.0.1:8082`. Nginx meneruskan request ke FastAPI.

FastAPI mengambil data prakiraan dari Open-Meteo dan peringatan cuaca resmi dari BMKG. Data akun disimpan di SQLite pada volume Docker. Core API dan Nginx berjalan dalam container terpisah dengan batas memori masing-masing 256 MB dan 64 MB. Port host `8082` terikat ke loopback STB dan diteruskan ke port `80` pada container Nginx.

## Akses dan dokumentasi API

| Akses | Alamat |
| --- | --- |
| Gateway dari STB | `http://127.0.0.1:8082` |
| Base URL publik | [https://apayapapaya.stei.site](https://apayapapaya.stei.site/api/v1/health) |
| Swagger UI | [https://apayapapaya.stei.site/docs](https://apayapapaya.stei.site/docs) |
| Spesifikasi OpenAPI 3.1 | [https://apayapapaya.stei.site/openapi.json](https://apayapapaya.stei.site/openapi.json) |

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
| `GET /api/v1/user-data` | JWT | Mengambil data aktivitas dan preferensi milik akun beserta nomor revisinya. |
| `PUT /api/v1/user-data` | JWT | Menyimpan data aktivitas dan preferensi akun dengan nomor revisi terakhir. |

`GET /api/v1/user-data` mengembalikan `{"revision": 0, "data": null}` jika akun belum memiliki data. Untuk menyimpan, kirim `{"revision": 0, "data": {...}}` dengan JWT pengguna; respons memuat revisi baru. Jika revisi sudah berubah, server mengembalikan 409 dan tidak menimpa data. Data pengguna dibatasi 200.000 byte setelah diserialisasi; gateway menerima body hingga 256 KB. Endpoint ini hanya untuk akun yang bersangkutan, bukan API mitra.

Pada 29 November 2026, pembaruan endpoint ini diterapkan pada STB dari perubahan lokal yang belum di-commit. Container core menggunakan image `aeriva-userdata:staged` turunan image sebelumnya `aeriva-offline:eb27906`; berkas konfigurasi offline dan Nginx pada STB juga telah disesuaikan. Backup SQLite dibuat di volume `/data` sebelum penerapan. Pastikan perubahan source dan `nginx.conf` ini masuk ke repositori sebelum deployment berikutnya, agar versi lama tidak menimpa endpoint baru. Perubahan belum otomatis tersedia di GitHub.

## Contoh request

Ketiga endpoint lingkungan menerima `lat` dan `lon` dalam koordinat WGS84 serta `start` dan `end` dalam ISO 8601 dengan zona waktu. Rentang bersifat inklusif di awal dan eksklusif di akhir. Gunakan waktu antara awal jam UTC saat ini dan akhir hari UTC kelima, dengan hari ini dihitung sebagai hari pertama.

```sh
BASE_URL=https://apayapapaya.stei.site
curl --fail-with-body -G "$BASE_URL/api/v1/environment/assessment" \
  -H "X-API-Key: $AERIVA_API_KEY" \
  --data-urlencode 'lat=-6.9175' \
  --data-urlencode 'lon=107.6191' \
  --data-urlencode "start=$START" \
  --data-urlencode "end=$END"
```

Siapkan `AERIVA_API_KEY` melalui kanal privat. Isi `START` dan `END` dengan waktu awal dan akhir pengujian. Untuk uji langsung dari STB, `BASE_URL` dapat diganti dengan `http://127.0.0.1:8082`. Struktur response lengkap tersedia di Swagger UI. Nilai indikator `null` berarti data tidak tersedia.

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

Connector publik diinstal melalui `apt` dan dikelola oleh systemd. Deployment ini tidak menggunakan profil `public` pada Docker Compose. Periksa alur request dari STB dan dari jaringan luar:

```sh
# Dari STB
systemctl is-active cloudflared
curl -fsS http://localhost:80/api/v1/health

# Dari jaringan luar
curl -fsS https://apayapapaya.stei.site/api/v1/health
```

Jika health di port `8082` berhasil tetapi port `80` mengembalikan `404`, periksa route CasaOS. Setelah reboot STB, cek kembali health publik, Swagger UI, dan OpenAPI.
