# Aeriva Mobile

Frontend React Native + Expo berdasarkan frame **AERIVA** dalam `AERIVA.pen` dan ekspor HTML/Tailwind yang diberikan. Board referensi Apple Fitness/Mobbin tidak diimpor.

## Jalankan

Gunakan Node.js yang didukung Expo SDK 58. Di folder `mobile`, jalankan:

```sh
npm ci
cp -n .env.example .env
npx expo start
```

### Pivot: Rekam olahraga dan simpan privat

Mode live membuka Home/Explore/Record/Activity/Profile baru setelah login. Weather menampilkan jam yang tersedia untuk tanggal WIB terpilih. Rencana bisa dibuat, diubah, dan dihapus tanpa prakiraan lengkap; perbandingan skor tidak ditampilkan jika salah satu waktu tidak dapat dinilai. Acara LocalLoop yang disimpan ke kalender terpisah dari rencana latihan dan bukan pendaftaran. Di CourtSlot, data slot yang sudah berumur lebih dari lima menit tidak dianggap tersedia. Web tidak merekam GPS. `EXPO_PUBLIC_LEGACY_UI=1` di development memilih UI lama untuk regresi, bukan konfigurasi APK.

Tampilan mengikuti prototype untuk dock, Home (peta penuh), Explore, Activity, Profile, Weather, dan alur inti Record. Pilih **Gelora Bung Karno, Jakarta Pusat** di pencarian area untuk membandingkan peta lokasi yang sama dengan prototype. App tidak menyalin angka contoh, garis loop ilustratif, data akun, atau indikator prakiraan yang tidak tersedia. Tampilan kalender/rutinitas, detail partner, dan fitur lanjutan belum disamakan layar per layar.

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

Gunakan Expo Go SDK 58 untuk alur yang tidak memerlukan widget atau notifikasi. Untuk menguji fitur Android tersebut, siapkan Android SDK, hubungkan perangkat/emulator, lalu jalankan `npx expo run:android` dan `npx expo start --dev-client`. Jika jaringan lokal tidak terhubung, coba `npx expo start --dev-client --tunnel`. Tunnel Metro ini tidak mengekspos Integration API.

Mode live (default) menggunakan `EXPO_PUBLIC_AERIVA_BASE_URL` untuk login,
registrasi, dan prakiraan Home. Isi `EXPO_PUBLIC_INTEGRATION_URL` dengan origin
Integration API yang berjalan terpisah dari STB. Jika belum dikonfigurasi,
fitur fasilitas publik tidak dapat mengambil data CourtSlot.
Gunakan URL yang dapat dijangkau perangkat, bukan `localhost` laptop dari HP.
APK release hanya menerima HTTPS. Jangan menaruh API key di env mobile.

Core publik belum mengizinkan login browser lintas origin (CORS), jadi uji live
di Expo native. Untuk pratinjau browser dengan data contoh, jalankan
`EXPO_PUBLIC_USE_MOCKS=1 npm run web`. Flag hanya berlaku di mode dev dan tidak
aktif otomatis saat request gagal.

## Coba alur

1. **Log in / Create account**: gunakan akun uji AERIVA atau buat akun dengan identitas fiktif. Login live meminta JWT dari Core; JWT hanya di memori selama sesi. Kata sandi tidak disimpan. Pada mode demo dev saja, form terisi identitas contoh dan tidak menghubungi Core.
2. Selesaikan onboarding untuk membuka **Home, Activities, Facilities, Discover, Profile**. Bahasa, angka, tanggal contoh, tata letak, ilustrasi, dan warna mengikuti desain berbahasa Inggris.
3. **Home (live)**: pilih area dan tanggal. Grafik hari ini menampilkan prakiraan 24 jam ke depan, termasuk ketika melewati tengah malam WIB. Ketuk tanggal aktif untuk memuat ulang. **Plan activity** membandingkan waktu berdasarkan prakiraan yang tersedia. Rencana dan rutinitas mingguan disimpan di perangkat.
4. **Activities → Logged → Log**: isi waktu sesi, simpan, buka detail, lalu isi atau ubah comfort check-in. Validasi menolak waktu selesai sebelum mulai dan sesi bertumpuk.
5. **Facilities → Fasilitas publik (live)**: buka fasilitas CourtSlot, pilih tanggal WIB, lalu tekan **Cek kondisi slot** pada jam mendatang yang tersedia. Daftar, detail, dan slot berasal dari integrator; kondisi lingkungan berasal dari Core AERIVA untuk jam slot dan koordinat fasilitas. Jika sudah malam, pilih **Hari berikutnya**. Rentang kalender CourtSlot bisa lebih panjang daripada horizon prakiraan AERIVA. Ketersediaan bukan konfirmasi reservasi.
6. **Referensi kesehatan (pratinjau)** tetap terpisah dari CourtSlot. Pencarian dan filter fasilitas kesehatan masih memakai contoh desain. **Discover**, pengaturan profil, personalisasi, checklist perlengkapan, dan preferensi aplikasi mengikuti komponen sumber desain.
7. **Rain & commute → Edit commute windows**: pilih jam berangkat dan pulang melalui dropdown WIB. Grafik hujan menunjukkan peluang hujan per jam. Aplikasi membandingkan kondisi pada jam prakiraan lengkap dalam rentang pilihan; jika datanya tidak cukup atau kondisinya serupa, aplikasi tidak memaksakan saran. Peringatan BMKG ditampilkan terpisah.
8. **Forgot password**, simpan nama di **Edit profile**, atau **Delete account** dari **Privacy & security** memakai Core yang sudah mendukung endpoint akun baru. Penghapusan meminta kata sandi dan melepaskan data lokal dari login, sesuai Pen. Ekspor dulu bila perlu menggunakan data itu lagi. Tombol **Clear data from deleted accounts** di Settings menghapus salinan terlepas pada perangkat ini.
9. **Notifications** dan **Home screen widget** tersedia di build Android khusus. Untuk menguji, beri izin, simpan jadwal di luar quiet hours, lalu pasang widget Small dan Medium dari launcher. Cek bahwa perubahan lokasi, opsi sembunyikan lokasi, dan logout memperbarui widget.
10. **Discover → Jelajahi acara LocalLoop**: pilih acara publik, lalu buka **Lihat outlook lingkungan**. Aplikasi memakai koordinat acara bila tersedia; kalau tidak ada, pilih distrik secara eksplisit. Outlook lokasi tidak berlaku untuk acara online.
11. Dari acara tatap muka, buka **Buat rencana kunjungan**. Pilih fasilitas, tanggal WIB, dan satu slot CourtSlot. Pratinjau menampilkan acara LocalLoop, hasil cek ulang slot, dan prakiraan AERIVA untuk lokasi serta waktu fasilitas. Tidak ada reservasi, pendaftaran acara, atau anggapan bahwa fasilitas adalah lokasi acara.

## Acuan visual dan aset

- [DesignApp](src/design/DesignApp.tsx) menghubungkan frame sumber ke navigasi dan state aplikasi.
- [PenNative](src/design/PenNative.tsx) menampilkan elemen sumber sebagai `View`, `Text`, `TextInput`, `Pressable`, `Image`, dan SVG native. Layar bukan screenshot yang diratakan atau WebView.
- [screens.json](src/design/screens.json) memuat 81 frame beserta keadaan alternatif dan bottom sheet; referensi komponen sudah di-resolve. [tokens.json](src/design/tokens.json) menyimpan nilai desain asli.
- [assets/pen](assets/pen) berisi enam gambar asli yang dipakai frame AERIVA dan font SF Pro dari ZIP. Font statis dihasilkan dari font yang sama untuk kompatibilitas Android.
- [icons.json](src/design/icons.json) berisi 80 outline SVG dari ekspor HTML, termasuk bentuk ikon navbar asli.
- Navbar mengacu pada sumber: lebar 350, radius 26, material `#24262BCA`, icon well 36, ikon 18, label 11–12. Layar web dibatasi lebar 390; perangkat native mengikuti lebar layar dan safe area perangkat.

Impor ulang sumber bila diperlukan:

```sh
python scripts/import-pen.py /path/to/AERIVA_2.zip
# Atau gunakan AERIVA.pen yang memiliki folder images/ dan fonts/ di sebelahnya.
python scripts/import-export.py /path/to/export.html
python scripts/instance-fonts.py
```

Pembuatan font memerlukan `fonttools`. Proses impor tidak dibutuhkan untuk menjalankan aplikasi karena hasilnya sudah disertakan. Impor HTML juga membuat frame referensi sementara di `.expo/visual-reference` untuk pembandingan; file sumber tidak diubah.

## Batas implementasi

Mode live menghubungkan login, kartu Home, grafik detail indikator, dan kondisi
slot ke Core. Alur fasilitas CourtSlot memakai integrator. Jika CourtSlot tidak
memberikan koordinat fasilitas, aplikasi tidak menebak lokasinya. **Use my current location**
menggunakan koordinat perangkat, bukan perkiraan pusat distrik. Lokasi Home dan
rencana disimpan terpisah di perangkat dan dikirim ke Core saat meminta prakiraan.
Jika GPS tidak tersedia, pengguna tetap dapat memilih area referensi secara manual.
Peta referensi di pemilih area bisa digeser dan diperbesar dengan pinch atau
tombol `+`/`−`. Menggeser peta tidak mengganti area yang dipilih lewat pencarian atau GPS.
Log sesi menyimpan nama area saja, bukan koordinat atau rute.
Jam commute pagi dan sore dipilih lewat dropdown WIB dengan interval 15 menit.
Jika pembaruan pada tanggal yang sama gagal, data sebelumnya ditandai sebagai
 prakiraan lama. Detail sesi di distrik referensi dapat menampilkan estimasi
 cuaca arsip untuk jam yang dicatat. Arsip bisa terlambat dan tidak mengisi AQI,
 UV, korelasi kesehatan, atau kondisi GPS tanpa distrik. Notifikasi lokal
 dijadwalkan dari rencana dan prakiraan yang terakhir dimuat, bukan push yang
 memantau perubahan prakiraan saat aplikasi ditutup. Widget memakai snapshot
 tersimpan, bukan GPS latar belakang. Edit email dan foto akun
 serta verifikasi SMTP dan Android di perangkat masih terpisah. Lihat [audit alur](flow-audit.md).

## Verifikasi

```sh
npm run typecheck
npm test
node --test ../mobile-rules/activity-planning.test.mjs
npm run test:ui
AERIVA_UI_LIVE=1 npm run test:ui
AERIVA_UI_PIVOT=1 npm run test:ui
```

Tes UI memakai Playwright (Microsoft Edge pada Windows; Chromium pada sistem lain). Mode bawaan memeriksa 81 frame pada 320×568 dan 390×844, interaksi panel, dan gestur peta. Mode live memakai respons HTTP tiruan untuk memeriksa onboarding, rencana, log sesi, prakiraan, dan CourtSlot. Di browser mode demo, `/?screen=I4T1y` membuka Home; ID lain tersedia di `screens.json`.

Pratinjau web dan `npx expo export --platform android --output-dir dist` tidak menggantikan uji APK. Gunakan build khusus untuk memverifikasi pengiriman notifikasi, izin Android, dan widget Small/Medium.
