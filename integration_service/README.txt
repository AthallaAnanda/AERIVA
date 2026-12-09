AERIVA Integration API — Tugas 3

Jalankan layanan ini di laptop atau server terpisah, bukan STB. Dari root repo
AERIVA, pakai lingkungan Python dengan dependensi `requirements.txt`.

  umask 077
  cp -n integration/.env.example integration/.env
  # Isi key CourtSlot dan LocalLoop yang diterbitkan untuk AERIVA di editor lokal.
  set -a
  . integration/.env
  set +a
  python -m integration.smoke
  python -m uvicorn integration_service.main:app --host 127.0.0.1 --port 8090 --no-access-log

Health: http://127.0.0.1:8090/api/health
OpenAPI: http://127.0.0.1:8090/docs
Untuk Expo Web lokal, isi INTEGRATION_CORS_ORIGINS dengan origin yang tepat.
Untuk APK release, jalankan integrasi di balik HTTPS. Jangan publikasikan
service dari STB atau memasukkan API key partner ke APK.

QA Android dari laptop: dengan Uvicorn tetap di 127.0.0.1, jalankan
  cloudflared tunnel --url http://127.0.0.1:8090 --no-autoupdate
Isi EXPO_PUBLIC_INTEGRATION_URL di mobile/.env dengan URL HTTPS tunnel, lalu
mulai ulang Expo. Dari jaringan seluler, cek /api/health (200) dan /api/events
tanpa token (401), kemudian login dari app dan jalankan demo tiga layanan.
Tunnel ini bukan tunnel Metro. URL Quick Tunnel bisa berubah saat dijalankan
ulang; jangan pakai URL ini untuk APK pengumpulan. Jika laptop tetap menjadi
host saat dinilai, pakai hostname HTTPS tetap dan jaga kedua proses tetap aktif.

Alur autentikasi: aplikasi login ke POST /api/v1/auth/login di core AERIVA.
Semua endpoint data di bawah menerima Authorization: Bearer <JWT pengguna>.
Integrator memverifikasi JWT ke GET /api/v1/auth/me dan menggunakannya untuk
assessment AERIVA. JWT tidak dikirim ke partner. Panggilan baca ke CourtSlot
dan LocalLoop hanya memakai key masing-masing dari env sisi server.

GET /api/events                                Katalog LocalLoop
GET /api/events/{event_id}                     Detail acara published
GET /api/facilities                            Katalog CourtSlot
GET /api/facilities/{facility_id}              Detail fasilitas publik
GET /api/facilities/{facility_id}/availability  Slot CourtSlot; perlu start/end
GET /api/event-outlook                         event_id, lat/lon opsional
GET /api/visit-preview                         facility_id, event_id opsional,
                                                start/end dan lat/lon opsional

Untuk outlook acara, assessment memakai koordinat acara, atau lat/lon yang
dipilih pengguna. Jika keduanya tidak tersedia, respons meminta lokasi.
Outlook tidak berlaku untuk acara online. Preview kunjungan memakai koordinat
fasilitas yang dipilih, kecuali pengguna mengirim koordinat lain. Jika tidak
ada start/end eksplisit, preview boleh memakai jadwal acara yang tersedia.
Rentang input berzona ISO 8601 bersifat [start,end); CourtSlot maksimal 14 hari.
Horizon prakiraan AERIVA lebih pendek dan ditegakkan core. Acara dan fasilitas
tidak otomatis dianggap berada di tempat yang sama. Tidak ada operasi write.

Respons sumber memakai `status` dan `data` saat available. Jika satu sumber
gagal, sumber lain tetap dikembalikan. `unavailable` bisa membawa `http_status`
dan `retry_after`; pesan mentah upstream tidak diteruskan. Respons input tidak
valid memakai 422, sesi invalid 401, dan core auth yang tidak terjangkau 503.
Tampilkan secara jelas bahwa ketersediaan CourtSlot bukan konfirmasi reservasi.
Budget gabungan 10 detik per request, termasuk verifikasi sesi, dengan maksimal
satu retry untuk gangguan sementara dan tanpa mengikuti redirect.

Alur Expo: Discover → Jelajahi acara LocalLoop → detail → outlook. Jika
koordinat tidak ada, pengguna memilih distrik. Untuk Rencana kunjungan, Expo
memanggil /api/visit-preview dengan event_id, facility_id, start, dan end dari
slot yang dipilih; koordinat fasilitas tetap berasal dari CourtSlot.

Partner: CourtSlot https://courtslot.stei.fun/api/docs (60 req/menit per key);
LocalLoop https://localloop.stei.fun/api/docs (kuota belum dijamin). Koordinasi
akses atau perubahan kontrak melalui kontak tim di API Registry.

Tes lokal: python -m unittest discover -s tests -v
