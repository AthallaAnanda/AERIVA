# AERIVA Mobile

Aplikasi React Native dan Expo untuk mencatat aktivitas olahraga secara privat, melihat prakiraan, serta menemukan acara LocalLoop dan fasilitas CourtSlot.

## Jalankan di Android

Clone seluruh repositori dan jalankan perintah berikut dari `mobile/`. Gunakan Node.js yang didukung Expo SDK 58 serta perangkat Android yang muncul pada `adb devices -l`.

```sh
npm ci
npx expo run:android --device
```

Jika development build sudah terpasang, jalankan `npx expo start --dev-client` dari `mobile/` lalu tekan `a` untuk membuka perangkat yang tersambung. Perekam GPS, database terenkripsi, sensor, dan widget memerlukan development build yang memuat modul native. Biarkan direktori `mobile-rules/` sejajar dengan `mobile/`.

## Build APK pengumpulan

Gunakan checkout Git bersih di `main` tanpa direktori `mobile/android/` hasil build emulator. Login dengan akun Expo yang punya akses ke proyek AERIVA yang sudah ditautkan.

```sh
npx --yes eas-cli@latest login
npx --yes eas-cli@latest build --platform android --profile submission
```

Profil `submission` di [`eas.json`](eas.json) menghasilkan APK rilis yang bisa dipasang langsung. Pastikan penandatanganan memakai kredensial Android yang sudah disepakati tim. Unduh file dari halaman build EAS, pasang dan cek pada Android tanpa Metro, lalu namai `Aplikasi_Release.apk`. Build memakai ikon, splash, serta origin API dari konfigurasi rilis. [Panduan APK Expo](https://docs.expo.dev/build-reference/apk/).

## Rekam olahraga dan simpan privat

Mode live membuka Home/Explore/Record/Activity/Profile baru setelah login. Weather menampilkan jam yang tersedia untuk tanggal WIB terpilih. Rencana bisa dibuat, diubah, dan dihapus tanpa prakiraan lengkap; perbandingan skor tidak ditampilkan jika salah satu waktu tidak dapat dinilai. Acara LocalLoop yang disimpan ke kalender terpisah dari rencana latihan dan bukan pendaftaran. Di CourtSlot, data slot yang sudah berumur lebih dari lima menit tidak dianggap tersedia. Web tidak merekam GPS.

Gunakan Home untuk memilih area dan melihat prakiraan. Peta dan kartu status menampilkan indikator saat data sedang dimuat. Pada rekaman, posisi dan arah gerak ditampilkan jika tersedia. Saat basemap belum tersedia, tampilan rekaman tetap dapat menampilkan data GPS dan jejak yang sudah direkam.

**Perekam perlu development build baru**, bukan Expo Go atau dev client yang dibuat sebelum pivot. Di checkout bersih tanpa folder native dari build lain, pasang dependensi lalu gunakan `npx expo run:android --device` dengan Android SDK/ADB dan HP yang terhubung. Jika membangun dari salinan sementara `mobile/`, salin juga `mobile-rules/` sebagai folder sejajar agar `../mobile-rules` tersedia untuk Metro dan impor aplikasi. Untuk membuka build yang sudah terpasang, jalankan `npx expo start --dev-client`. Gunakan `npx expo run:ios --device` dari macOS/Xcode untuk iPhone. Jangan menjalankan prebuild `--clean` pada folder native yang punya perubahan lokal yang belum disimpan.

1. Login saat online. Dari **Record**, pilih olahraga, lalu **Start GPS recording** dan beri izin. Langkah persiapan tidak mulai merekam. Olahraga indoor dan izin GPS yang ditolak bisa memakai **Record duration only** atau log manual.
2. Kunci layar saat bergerak. Coba juga putus internet tanpa mematikan GPS, lalu kembali ke app, **Pause**, **Resume**, **Lap**, dan **Finish**. Cek waktu aktif berhenti saat jeda dan jarak tidak melompati gap GPS. Simpan dan buka detail di Activity.
3. Saat ada rekaman, coba hentikan proses aplikasi lalu buka lagi. **Recover recording** memuat bagian terakhir yang tersimpan, tidak menjanjikan perekaman terus berjalan setelah penghentian paksa. Ulangi simpan dua kali dan verifikasi hanya satu aktivitas tersimpan.
4. Tes log manual, buang draf, dan login akun lain. Rekaman baru menggunakan SQLite terenkripsi dengan kunci dari penyimpanan aman OS, tidak ikut dikirim ke Core/partner, dan tidak disinkronkan. Salinan log manual lama dilakukan hanya setelah pemilik mengonfirmasi **Copy previous activity log**; sumber lama, rencana, dan rutinitas tidak ditimpa.

Core baru mengembalikan `recording_id` stabil dari `/auth/me`. Migrasi memakai namespace jurnal P2 sesuai generasi yang aktif saat migrasi, dan reset berikutnya tidak mengganti namespace itu. Jika Core masih versi sebelumnya, aplikasi memakai fallback generasi JWT yang sudah diverifikasi; reset sebelum migrasi tidak dapat menghubungkan namespace generasi lama secara otomatis. Jangan pulihkan jurnal berdasarkan email atau ID baris. JWT tidak disimpan untuk pemulihan offline.

**Daftar pada UI pivot** memerlukan Core baru dan SMTP yang dikonfigurasi di server (`RESET_SMTP_HOST`, `RESET_FROM`, serta opsi port/kredensial). Reset via tautan juga membutuhkan `RESET_PUBLIC_ORIGIN` HTTPS. Uji pengiriman kode dan tautan pada inbox staging; tes otomatis tidak membuktikan email sungguhan terkirim. Endpoint lama tetap tersedia selama kompatibilitas, bukan fallback otomatis untuk UI pivot.

#### Android A1 tanpa akun STB

Jika sudah punya akun Core yang diuji, pilih **Log in**, bukan **Sign up**; OTP hanya untuk pendaftaran. Jika belum punya akun dan Core STB belum mendukung OTP, pakai dua akun sekali pakai di Core lokal. Ini menguji login HTTP nyata, GPS, dan isolasi jurnal di tablet, bukan pendaftaran SMTP atau prakiraan/integrasi live dari STB.

1. Dari root repo `AERIVA`, jalankan `.venv/bin/python -m scripts.a1_local_core` dan biarkan terminalnya terbuka. Gunakan email dan kata sandi QA yang muncul **di terminal lokal**; jangan kirim ke chat. Server hanya mendengarkan di `127.0.0.1:18080`, membuat database sementara terpisah, dan tidak mengirim email. Akun baru dibuat setiap server dijalankan ulang, jadi pertahankan proses yang sama sampai QA selesai.
2. Dengan tablet terhubung via USB, hentikan Metro lama dengan `Ctrl+C`. Dari direktori **salinan build** yang berisi perbaikan terbaru (bukan direktori `android/`), jalankan:

   ```sh
   adb reverse tcp:18080 tcp:18080
   adb reverse tcp:8081 tcp:8081
   EXPO_NO_DOTENV=1 EXPO_PUBLIC_USE_MOCKS=0 \
     EXPO_PUBLIC_AERIVA_BASE_URL=http://127.0.0.1:18080 \
     npx expo start --dev-client --localhost
   ```

3. Tekan `a` di terminal Metro. Pada tablet pilih **Log in** dengan akun pertama. Selesaikan onboarding, lalu uji Record. Akun kedua untuk cek isolasi jurnal. Untuk tes GPS di luar jangkauan USB, buka layar Record selagi masih terhubung terlebih dahulu; jangan berharap login atau memuat ulang bundle saat koneksi ke Core/Metro terputus. Jangan hapus data aplikasi untuk mengulang skenario pemulihan.

### Pivot P6: Peta, rute tersimpan, dan model udara

1. Di build native, rekam aktivitas GPS dan buka detailnya. Pilih **Save as private route**. Dari **Explore → Routes & navigation**, buka rute, pan/zoom, lalu **Prepare to follow route**. Rute juga bisa dipilih dari form rencana latihan. Lintasan rekaman dan rute tersimpan berbeda: rute berwarna biru putus-putus, dan aplikasi tidak menghubungkan bagian GPS yang terputus.
2. Coba putus jaringan: geometri rute dan panduan jarak ke garis dengan GPS yang masih akurat tetap tersedia. Ini belum navigasi belokan, pemeriksaan akses jalan, atau hitung ulang rute.
3. Basemap default memakai data **OpenStreetMap** melalui OpenFreeMap, dengan atribusi OpenStreetMap / OpenMapTiles yang terlihat. Peta Home memuat area GPS setelah lokasi didapat. Rekaman GPS membuka tampilan peta dan mengikuti titik GPS terbaru. Tombol **Hide online map** menyembunyikan basemap. Detail rute privat memakai **Load online map**. Permintaan hanya berisi indeks tile area yang dilihat, tanpa jejak, token, atau ID akun. Operator dapat mengganti sumbernya dengan raster XYZ HTTPS berizin (`EXPO_PUBLIC_MAP_TILE_URL`, `EXPO_PUBLIC_MAP_ATTRIBUTION`); aplikasi tidak mengakses server raster publik OSM. Unduhan offline tetap memerlukan raster berizin dan `EXPO_PUBLIC_MAP_OFFLINE_LICENSED=1` (maks. 48 tile/4 MiB dan 8 paket per pemilik). Peta OpenFreeMap default tidak diunduh sebagai paket offline. Rute yang direkam tetap tersedia offline, tanpa basemap jika belum diunduh.
4. Untuk **Analyse route air**, pasang `EXPO_PUBLIC_ACTIVITY_URL` ke layanan aktivitas staging yang mengaktifkan sumber CAMS sesuai [kontrak P6](../activity_service/README.md#p6-kondisi-udara-sepanjang-rute). App meminta blok model seukuran sekitar 45 km/3 jam, bukan mengirim GPS mentah. Data cakupan di bawah 75% waktu berlalu tidak menghasilkan rata-rata sesi. Snapshot prakiraan area saat menyiapkan rekaman disimpan terpisah dari estimasi setelah sesi. Berbagi ringkasan udara tidak menyertakan rute, lokasi, nama aktivitas, atau hasil check-in.

### Pivot P7: Berkas aktivitas, sensor, dan latihan

1. Instal development build baru (Expo Go atau build yang lebih lama tidak memuat modul pemilih berkas, berbagi, dan Bluetooth P7). Buka **Activity → Import activity file**, pilih olahraga, lalu pilih satu berkas GPX, TCX, atau FIT sampai 2 MiB. Import FIT membaca satu sesi dengan CRC valid; GPX/TCX memerlukan titik/rekaman bertimestamp dan tidak memuat DTD. Pratinjau menampilkan gap dan sampel yang tidak bisa dipakai. Berkas asli tidak ditimpa dan hasil impor ada di jurnal privat. Sistem mendeteksi duplikat dari urutan waktu dan posisi sampel, bukan dari nama berkas.
2. Di detail aktivitas pilih **Export GPX…** untuk koordinat dan waktu yang terekam, atau **Export private activity archive…** untuk JSON aktivitas tunggal yang juga dapat berisi sensor dan check-in. Aplikasi hanya membuka pemilih tujuan setelah konfirmasi; tujuan yang dipilih pengguna dapat menyimpan salinan sendiri. Jangan unggah berkas privat sebagai lampiran demo.
3. Saat **Recording**, buka **Heart-rate sensor** dan pindai sensor yang menyiarkan Bluetooth Heart Rate Service (`0x180D`). Pilih perangkat secara eksplisit. Saat panel ditutup atau aplikasi tidak di foreground, sensor dilepas; sambungkan ulang dari panel. Jeda GPS/putus sensor tidak mengisi angka palsu. Uji dengan chest strap atau perangkat yang benar-benar menyiarkan layanan ini. Cadence/power baru dibaca dari berkas yang mendukung, bukan dari pairing langsung.
4. Di **Training & performance**, buat target mingguan jarak, menit, atau jumlah aktivitas. Minggu mulai Senin WIB dan progres dihitung ulang saat riwayat berubah. Pilih interval kerja/istirahat; waktu mengikuti waktu aktif perekam. Rekor lokal GPS tidak dianggap hasil lomba, dan aktivitas impor/manual tidak dihitung untuk rekor GPS.

### Pivot P8: Komunitas pengikut yang disetujui

Pratinjau ini hanya tersedia pada **development build** dengan `EXPO_PUBLIC_COMMUNITY_PREVIEW=1` dan `EXPO_PUBLIC_ACTIVITY_URL` yang menunjuk layanan staging yang mengaktifkan [database komunitas terpisah](../activity_service/README.md#p8-komunitas-staging). Jangan aktifkan untuk akun produksi.

**Explore → Community** membuat alias dan kode undangan hanya setelah konfirmasi. Uji dengan dua akun: minta follow, tolak/terima, pratinjau kartu dari aktivitas GPS lokal, lalu pilih **Publish to approved followers**. Kartu berisi olahraga, jarak dibulatkan (100 m), durasi aktif dibulatkan (menit), dan tema; tidak ada judul aktivitas, lokasi, jejak, waktu sesi, sensor, atau check-in. Uji kudos, mute, block, report, dan penarikan kartu. Hapus aktivitas lokal baru diperbolehkan setelah publikasi yang diketahui telah ditarik; bila hasil request pernah tidak pasti, gunakan **Withdraw and clear pending card**.

Penyimpanan privat tidak memublikasikan apa pun. Pesan/klub, leaderboard, publikasi rute, lokasi live, dan web produksi belum tersedia. Jangan lanjut ke pilot publik sebelum penghapusan akun lintas layanan, moderasi operasional, dan QA privasi selesai.

## Konfigurasi layanan

Mode live memakai `https://apayapapaya.stei.site` sebagai origin HTTPS Core dan integrator. Untuk mengganti konfigurasi saat pengembangan, salin [`.env.example`](.env.example) menjadi `.env` dan isi `EXPO_PUBLIC_AERIVA_BASE_URL` serta `EXPO_PUBLIC_INTEGRATION_URL` sesuai lingkungan. Mulai ulang Metro setelah mengganti variabel Expo. API key LocalLoop dan CourtSlot disimpan di server integrator. APK memakai JWT yang didapat dari login Core.

Untuk emulator Android Studio, integrator lokal yang dijalankan pada laptop dapat diakses lewat `http://10.0.2.2:8090`. Gunakan HTTPS untuk rilis. Jika perlu akses Metro dari jaringan lain, `npx expo start --dev-client --tunnel` membuka akses ke bundel pengembangan. Integrator tetap membutuhkan alamat terpisah yang dapat dijangkau perangkat.

## Coba alur

1. **Log in** dengan akun uji yang disediakan tim. Jika ingin menguji registrasi, pastikan Core dan SMTP sudah siap untuk kode verifikasi. Detail konfigurasi tercatat di bagian perekaman.
2. **Home** menampilkan area, peta, dan ringkasan prakiraan. Cari area atau pakai lokasi perangkat. Buka **Weather** untuk membaca per jam dan **Plan** untuk menyiapkan aktivitas.
3. **Record** membuka pilihan olahraga dan mode GPS atau durasi. Berikan izin lokasi bila diminta, selesaikan rekaman, lalu cek hasil pada **Activity**.
4. **Explore → Events** menyaring acara olahraga LocalLoop. Buka kartu acara untuk melihat detail. Outlook lingkungan membutuhkan koordinat atau area yang dipilih pengguna.
5. **Explore → Facilities** menyaring fasilitas publik CourtSlot. Buka kartu untuk mengecek slot dan kondisi pada waktu yang dipilih. Reservasi dikelola oleh penyedia fasilitas.
6. **Profile** memberi akses profil, notifikasi, dan privasi. Alur ganti kata sandi dan penghapusan akun memerlukan endpoint Core yang sesuai.

## Acuan visual dan batas implementasi

[DesignApp](src/design/DesignApp.tsx) menangani akun dan onboarding, sedangkan [PivotApp](src/pivot/PivotApp.tsx) mengatur navigasi layar utama. [Ikon](assets/app-icon.png) dan [aset splash](assets/splash-icon.png) dipakai oleh konfigurasi Expo. [Splash animasi](src/pivot/AnimatedSplash.tsx) tampil saat aplikasi disiapkan.

Cakupan prakiraan dan peluang hujan mengikuti penyedia data. Aplikasi menandai keadaan kosong atau gagal ketika layanan tidak dapat memberi data. Rute GPS tersimpan di perangkat. Notifikasi lokal dan widget memakai snapshot yang terakhir dimuat. Alur di [audit prototype](../docs/PROTOTYPE-PARITY-AUDIT.md) dan [flow audit](flow-audit.md) dapat digunakan untuk melacak riwayat desain.

## Verifikasi

```sh
npm run typecheck
npm test
npm run test:jest
node --test ../mobile-rules/activity-planning.test.mjs
AERIVA_UI_PIVOT=1 npm run test:ui
```

Tes browser memakai Playwright dan respons HTTP uji. Gunakan `$env:AERIVA_UI_PIVOT = "1"` di PowerShell sebelum `npm run test:ui`. Sebagian skenario historis masih memakai nama navigasi lama. Untuk instalasi, izin, GPS, notifikasi dan widget, lakukan pengujian tersendiri pada build Android.

Pratinjau web dan `npx expo export --platform android --output-dir dist` tidak menggantikan uji APK. Gunakan build khusus untuk memverifikasi pengiriman notifikasi, izin Android, dan widget Small/Medium.
