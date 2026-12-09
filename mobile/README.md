# Aeriva Mobile

Frontend React Native + Expo berdasarkan frame **AERIVA** dalam `AERIVA.pen` dan ekspor HTML/Tailwind yang diberikan. Board referensi Apple Fitness/Mobbin tidak diimpor.

## Jalankan

Gunakan Node.js yang didukung Expo SDK 58. Di folder `mobile`, jalankan:

```sh
npm ci
cp -n .env.example .env
npx expo start
```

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
```

Tes UI memakai Playwright (Microsoft Edge pada Windows; Chromium pada sistem lain). Mode bawaan memeriksa 81 frame pada 320×568 dan 390×844, interaksi panel, dan gestur peta. Mode live memakai respons HTTP tiruan untuk memeriksa onboarding, rencana, log sesi, prakiraan, dan CourtSlot. Di browser mode demo, `/?screen=I4T1y` membuka Home; ID lain tersedia di `screens.json`.

Pratinjau web dan `npx expo export --platform android --output-dir dist` tidak menggantikan uji APK. Gunakan build khusus untuk memverifikasi pengiriman notifikasi, izin Android, dan widget Small/Medium.
