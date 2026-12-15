# API privat aktivitas (fondasi P5)

Layanan ini terpisah dari Core STB dan integrator LocalLoop/CourtSlot. Sinkronisasi jejak belum tersambung ke aplikasi; gunakan data uji saja. Penyimpanan hosted terenkripsi, backup/retensi, pencabutan consent dari perangkat, dan penghapusan seluruh aktivitas saat akun Core dihapus belum siap. P6 dapat menggunakan endpoint model udara yang terpisah dan tidak menyimpan GPS.

## Jalankan lokal

Dari root AERIVA, siapkan direktori privat yang bisa ditulis dan set `ACTIVITY_DATABASE_PATH` ke file SQLite di dalamnya. `AERIVA_BASE_URL` harus origin HTTPS Core staging yang sudah mengembalikan `recording_id` pada `/api/v1/auth/me`.

```sh
umask 077
.venv/bin/uvicorn activity_service.main:local_development_app --factory --host 127.0.0.1 --port 8011 --no-access-log
.venv/bin/python -m pytest -q tests/test_activity_service.py
```

Semua endpoint memverifikasi JWT dengan Core dan memakai `recording_id` dari respons terautentikasi, bukan email, ID baris, atau klaim dari body. Tidak ada kunci partner, proyeksi publik, atau unggahan ke `/api/v1/user-data`.

## Kontrak v1

Prefix `/api/v1/activities`. Kecuali dinyatakan lain, body JSON memerlukan `Content-Type: application/json`. Semua respons memakai `Cache-Control: no-store`.

| Operasi | Kontrak |
|---|---|
| `GET /consent`, `PUT /consent` | Default `{ "enabled": false, "generation": 0 }`. Kirim `enabled` dan `generation` terakhir untuk mengubah. Mematikan consent menghentikan unggahan/ubah, tetapi tidak otomatis menghapus salinan cloud. Baca dan hapus oleh pemilik tetap tersedia. |
| `PUT /{uuid}/manifest` | `metadata` dan array `chunks` berupa SHA-256 berurutan dari byte JSON identik. Gunakan UUID stabil. Retry manifest yang sama aman; data berbeda pada ID yang sama menghasilkan `409`. |
| `PUT /{uuid}/chunks/{ordinal}` | Array titik berurutan, indeks mulai 0. Checksum harus cocok dengan manifest. Maksimum 64 potongan per aktivitas, 2.000 titik dan 192 KiB per potongan, 128 MiB jejak per pemilik. |
| `POST /{uuid}/commit` | Hanya menerbitkan aktivitas ke riwayat privat setelah semua potongan ada dan urut. Pengulangan tidak membuat aktivitas kedua. |
| `GET /`, `GET /{uuid}`, `GET /{uuid}/chunks/{ordinal}` | Baca revisi/metadata/potongan milik akun; daftar memakai cursor `after` dan tidak menampilkan unggahan belum tuntas. Klien dapat memeriksa `X-Chunk-SHA256` atas byte respons sebelum menyimpan. Daftar ini bukan feed perubahan inkremental. |
| `PATCH /{uuid}` | Ubah `title` dengan `revision` yang sesuai. Edit lintasan belum didukung; tidak ada penimpaan diam-diam saat revisi berbeda. |
| `DELETE /{uuid}` | `X-Activity-Revision` wajib. Hapus potongan dan metadata, pertahankan tombstone agar retry lama tidak menghidupkan ulang aktivitas. `0` bisa menandai ID lokal yang belum diunggah. |

Manifest, potongan, commit, dan edit memerlukan `X-Sync-Generation` terbaru. Angka waktu adalah epoch ms; posisi WGS84, jarak meter. Data dan metrik dikirim perangkat, bukan hasil verifikasi lomba. Jejak lama yang tidak memiliki UUID stabil belum boleh diunggah melalui API ini.

Sebelum mengaktifkan sinkronisasi: hubungkan antrean mobile dan pengunduhan antarperangkat, siapkan penghapusan akun lintas layanan, batasi trafik serta penyimpanan total, uji backup/restore dan ekspor pemilik, dan validasi Android/iOS. Jangan jalankan server ini di STB.

## P6: Kondisi udara sepanjang rute

`POST /api/v1/route-air` berbeda dari API sinkronisasi. App mengirim `{"cells":[{"row":209,"col":717,"at":1796860800000}]}` hanya setelah pengguna memilih **Analyse route air**. Server memeriksa sesi Core. Jika Core lama tidak punya `recording_id`, ID akun hanya dipakai untuk kuota sementara endpoint ini dan tetap tidak bisa membuka API aktivitas privat.

- `row` dan `col` merupakan indeks sel WGS84 0,4°. `at` adalah awal blok UTC tiga jam, bukan waktu mulai persis aktivitas. Tidak ada koordinat GPS mentah, ID aktivitas, urutan perjalanan, token Core yang diteruskan, maupun penyimpanan jejak oleh endpoint ini.
- Lookup CAMS Global via Open-Meteo dikelompokkan per hari, maks. 32 sel-waktu, 4 tanggal UTC dan 4 pemeriksaan per pengguna per menit. Cache lokal proses menyimpan estimasi sel umum selama satu jam, tidak menyimpan relasi aktivitas atau pengguna. Data lebih lama dari 90 hari dan waktu di masa depan tidak diisi ulang dari data hari ini. `checked_at` adalah waktu pemeriksaan, bukan waktu penerbitan model.
- `ACTIVITY_ENABLE_CAMS=1` boleh dipakai untuk pengembangan/penggunaan nonkomersial yang diizinkan. Cek [lisensi Open-Meteo](https://open-meteo.com/en/licence) dan [dokumentasi CAMS Global](https://open-meteo.com/en/docs/air-quality-api) sebelum menyalakan sumber. Untuk penggunaan komersial, siapkan akses provider yang berlisensi di server terlebih dahulu; jangan menaruh kunci di Expo.
- Route-air tidak mengubah `planning-data` atau `session-history` di STB. Arahkan `EXPO_PUBLIC_ACTIVITY_URL` ke origin staging HTTPS khusus agar HP dapat mengakses endpoint ini.

## P8: Komunitas staging

Set `ACTIVITY_COMMUNITY_DATABASE_PATH` ke file SQLite **berbeda** dari `ACTIVITY_DATABASE_PATH` untuk memasang endpoint staging `/api/v1/community`. Tanpa path tersebut seluruh API komunitas tidak dipasang. Core harus memakai identitas stabil `recording_id`; kode undangan tidak menyertakan email atau ID akun. Untuk menguji moderasi, atur `ACTIVITY_COMMUNITY_MODERATORS` ke daftar `recording_id` akun moderator staging yang dipisahkan koma. Jangan log kredensial atau gunakan basis data akun produksi.

| Endpoint | Perilaku |
|---|---|
| `GET /me`, `PUT /me`, `DELETE /me` | Lihat relasi sendiri; aktifkan komunitas dengan alias dan `consent: "approved-followers-v1"`; keluar menarik semua kartu dan membatalkan relasi. Tidak menghapus jurnal privat. |
| `PUT/DELETE /following/{invite}`, `PUT/DELETE /followers/{invite}` | Minta/batalkan, atau setujui/hapus. Permintaan tertunda tidak memberi akses kartu bahkan lewat ID langsung. |
| `PUT/DELETE /restrictions/{block\|mute}/{invite}` | Block memutus kedua arah. Mute menyembunyikan feed dan kartu langsung bagi pemilih. Unblock tidak menghidupkan relasi lama. |
| `PUT/DELETE /publications/{local_uuid}`, `GET /publications` | Publikasikan proyeksi kecil untuk pengikut yang disetujui dan lihat publikasi sendiri. Hapus membuat tombstone; retry lama atau moderasi tidak bisa menerbitkan ulang ID itu. |
| `GET /feed`, `GET /cards/{card_uuid}`, `PUT/DELETE /cards/{card_uuid}/kudos` | Baca melalui pemeriksaan pengguna, relasi, dan visibilitas yang sama. Ulang kudos tidak menggandakan suara. Tidak tersedia untuk pengguna anonim. |
| `PUT /cards/{card_uuid}/report`, `GET /reports`, `PATCH /reports/{report_uuid}` | Laporkan kartu yang dapat dilihat dengan alasan kategoris. Moderator yang terdaftar dapat meninjau dan `hide` atau `dismiss`. |

Backend tidak menerima koordinat, jejak, nama/judul aktivitas, waktu aktivitas, biometrik, atau check-in dalam proyeksi kartu. Kartu menyajikan metrik dari perangkat sebagai laporan pemilik, **bukan hasil kompetisi terverifikasi**. Sebelum produksi, hubungkan penghapusan akun Core lintas layanan, tetapkan retensi dan perlindungan moderator, serta uji batas trafik, status blok di seluruh permukaan, dan paparan informasi antarakun. Jangan mengaktifkan akses lokasi live, klub/chat/DM, rute publik, atau peringkat dengan kontrak ini.
