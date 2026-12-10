# Audit paritas AERIVA — baseline `d559ebbb`

**Lingkup:** rute mobile produksi (`mobile/src/pivot` dan layar yang dibuka lewat `mobile/src/design/DesignApp.tsx`) dibandingkan dengan `design/expo-prototype`. Nomor mengikuti halaman **AERIVA · Production Design** di `design/AERIVA.pen`; kanvas aktual berisi 01–55, termasuk 55 Rincian cuaca yang belum tercatat di handoff 54 layar. Angka di bawah adalah inventaris desain, bukan jumlah layar yang sudah lolos QA.

**Metode sebelum mengubah UI:** petakan rute, komponen dan kondisi cabang per alur. Bandingkan dua pasang tangkapan web yang sudah ada: `/tmp/opencode/aeriva-layout-review/{app,reference}-home.png` dan `/tmp/opencode/aeriva-layout-review/{app,reference}-record-prep.png`. Tangkapan referensi Record Prep masih terkena transisi putih, jadi dipakai untuk posisi dan susunan, bukan penilaian warna. Temuan lainnya di bawah berasal dari kode, bukan klaim pixel-diff. Belum ada verifikasi screen reader, Dynamic Type, atau seluruh matriks Android.

| Pen | Referensi Expo → produksi | Temuan baseline |
| --- | --- | --- |
| 01 | `HomeScreen` → `HomeScreen` | Search bar, AQI dan dock terlihat dekat; posisi AQI/kartu rute dan susunan kartu berbeda. Basemap live, atribusi, dan tidak adanya loop, plan atau AQI sampel adalah perbedaan data yang benar. |
| 02, 47 | `RecordPrepScreen`, `gps-unavailable` → `RecordPrep` | Map, tindakan, pilihan olahraga dan lembar bawah tersedia; heading dan isi sheet berbeda. Browser memang tidak punya GPS recorder native. Penolakan izin berupa status/fallback, bukan layar seperti referensi. |
| 03–04, 49, 53 | `RecordSessionScreen`, `gps-lost` → `RecordingScreen` | Kontrol dan angka live tersedia; opsi peta/statistik dan status GPS loss tidak memakai komposisi referensi. Jangan menggambar lintasan di celah GPS. |
| 05, 07, 50–51 | `SaveActivityScreen`, recovery/discard/save-failed → `RecordingScreen` | Review, recovery dan konfirmasi buang ada; gagal simpan masih menyatu dengan review, dan recovery/konfirmasi memakai heading generik. |
| 06, 29, 38 | `ActivityDetailScreen`, `ActivityExtras` → `SavedScreen` / `TrainingScreen` | Peta/angka/splits tersedia sesuai rekaman. Splits masih inline; check-in ditampilkan dari log lama tetapi belum bisa diisi lewat detail native. Performa latihan berbeda dari splits per aktivitas. |
| 08–09, 52 | `ActivityExtras` dan demo share → `ActivityAirPanel`, `CommunityScreen` | Gate cakupan dan share ringkasan asli ada; preview/konfirmasi berbagi referensi tidak sama. Community hanya staging, bukan share publik. |
| 10 | `ExploreScreen` → `MainTabScreens.ExploreScreen` | Kategori dan rute riil tersedia sebagian; segmen, live, dan companion tidak punya padanan fungsional. Hasil rute kosong bukan katalog demo. |
| 11–14, 48, 55 | `WeatherDetailScreen`, `Forecast unavailable` → `WeatherScreen` | Empat metrik dan pemilihan hari ada; missing/horizon state inline, komposisi detail dan hierarki skor masih berbeda. Jangan mengganti angka yang hilang dengan nol. |
| 15–20, 42–45 | `AccountFlow` → `AccountUI`, `SignupScreen`, `DesignApp` | Welcome/login/OTP/reset request sudah memakai komponen pivot. Gagal masuk inline; layar konfirmasi reset (`43–45`) belum tersambung ke mobile. Core STB belum menawarkan signup OTP. |
| 21–25 | `AccountFlow` → `OnboardingScreen` | Lima langkah terhubung; hasil dan teks tergantung profil/izin pengguna. Perlu perbandingan screenshot per langkah pada perangkat. |
| 26–27, 37 | `PlansScreen` → `PlanningScreens` | Form dan perbandingan masih satu layar; kalender masih tombol generik dan daftar harian, bukan segmented control + kartu minggu. Validasi WIB, jadwal dari pengguna, cuaca riil, dan target LocalLoop harus dipertahankan. |
| 28, 54 + manual Expo | `ActivityHistoryScreen`, `ManualActivityScreen` → `MainTabScreens`, `RecordingScreens`, `DesignApp` | History/empty tersedia; manual native berbeda bentuk dan pengguna web bisa dialihkan ke form dark lama. Jangan membuat GPS, splits atau pengukuran udara untuk entri manual. |
| 30–31 | `TabScreens.ProfileScreen`, `DiscoveryFlow.devices` → `MainTabScreens.ProfileScreen`, `TrainingScreens` | Profil tersedia; impor memakai file nyata GPX/TCX/FIT, bukan pilihan file contoh. Sensor sebenarnya ada pada pengaturan rekaman; konektor kesehatan referensi masih simulasi. |
| 32–35 | `DiscoveryFlow.events/facilities` → `LocalEvents`, `CourtFacilities` | **Selisih terbesar yang langsung terlihat:** Explore putih membuka layar hitam lama. List events memakai tombol dalam kartu, dan fasilitas tidak punya pencarian/filter seperti referensi. Detail slot riil harus tetap mengikat koordinat/waktu, termasuk status basi dan larangan menganggapnya reservasi. |
| 36 | `DiscoveryFlow.route` → `RouteScreens` | Rute pribadi nyata, petunjuk kedekatan dan pack opsional; tidak ada padanan katalog GBK, routing atau ETA seperti contoh. |
| 39–41, 46 | `DiscoveryFlow` → `CommunityScreen` / belum ada | Staging punya approval/report/kudos tanpa contoh publik. Klub, leaderboard, share live, dan web companion belum tersedia; tidak boleh menampilkan orang/pangkat/kontak/sinkronisasi fiktif. |

## Urutan perbaikan

1. Hilangkan UI dark lama dari alur partner pivot dan pakai kembali pola `FlowUI` referensi untuk layar turunan yang sesuai.
2. Dekatkan pilih waktu dan kalender ke struktur referensi tanpa mengubah kontrak forecast/WIB.
3. Tutup celah UI rekaman/detail yang memakai data nyata. Layar yang memerlukan layanan yang belum ada dipisahkan dari paritas visual; jangan menyalin `mockData` atau kontrol yang berpura-pura berhasil.

Paritas baru boleh disebut 1:1 setelah perbandingan state ekuivalen (kosong, terisi, loading, gagal) pada ukuran kompak/normal/lebar dan smoke test Android. Format peta, isi dari API, izin, status data, dan privasi dapat berbeda secara sengaja.

## Perbaikan tahap pertama (lokal)

- **32–35:** list dan detail partner dari Explore memakai UI terang; pencarian dan filter kategori memakai katalog dari API. Akses legacy tidak diganti. Target LocalLoop bukan registrasi. Prakiraan slot tetap memakai koordinat dan jam slot CourtSlot yang dipilih; data basi tidak mengonfirmasi kapasitas.
- **26–27, 37:** form menampilkan saran hanya untuk rentang yang punya prakiraan lengkap. Pembanding punya layar sendiri dan tombol memilih jam alternatif. Kalender memakai tab Saved/Calendar dan minggu Senin–Minggu WIB, dengan jarak dari jurnal, bukan target demo.
- **11–14, 48, 55:** hierarki detail mengikuti prototype: strip hari, skor hanya jika valid, tab metrik, grafik per jam, lalu kondisi. Data hilang dan tanggal di luar cakupan tetap dibedakan dari angka nol. Home tetap memakai basemap OSM nyata.
- **29, 38, 47, 51:** comfort check-in tersimpan di jurnal pemilik dan tidak ikut kartu Community; splits punya layar sendiri dari data yang benar-benar tersimpan. Penolakan akses GPS dan gagal simpan punya layar tindakan dan jalur fallback. Form manual native mengikuti pola field prototype; jarak opsional di prototype belum didukung.

**Bukti:** typecheck, 51 tes unit/integrasi mobile, 15 Playwright pivot (termasuk 320/390/430 px dengan fixture tes), 3 Playwright legacy yang relevan, 39 tes backend + 7 subtes, dan 5 tes aturan aktivitas lulus. Android bundle berhasil diekspor dengan mock nonaktif; ini bukan pengujian langsung di tablet atau bukti perubahan sudah dipasang. Untuk mengulang tangkapan layar alur yang disentuh, dari `mobile/` jalankan `AERIVA_UI_PIVOT=1 AERIVA_CAPTURE_PARITY=1 npx playwright test`.

**Berikutnya:** bandingkan Record aktif/jeda/peta/statistik, review penyimpanan dan detail/share di tablet dengan rekaman nyata. Tinjau ulang onboarding, Profile, routines dan fallback manual lama. Reset confirm, fitur sosial yang belum aktif, dan web companion tetap tercatat sebagai celah fungsional; jangan menggantinya dengan simulasi di aplikasi produksi.

## Sinkronisasi lanjutan

- **03–06, 49, 53:** Record memakai angka utama dan slot pause yang tetap, mode peta penuh dengan dock statistik, dan panel tab Air & Forecast / Splits. Review dan detail memakai susunan referensi: judul, peta jika ada rekaman, ringkasan metrik, lalu udara dan tindakan. Peta rekaman tetap offline; GPS yang hilang tidak menambah jejak atau jarak.
- **09, 52:** pratinjau kartu punya tiga tema, AQI model opsional, dan layar kartu siap. Ekspor SVG baru dilakukan lewat tindakan eksplisit di share sheet. Kartu tidak memuat peta, judul bebas, waktu/tanggal, identitas pengguna, atau check-in. Tidak ada publikasi otomatis; alur follower terpisah dan hanya tersedia pada staging yang mengaktifkannya.
- **43–45:** reset mobile menggunakan tautan asli yang ditempel dari email dan origin Core yang cocok. Layar sukses hanya muncul setelah konfirmasi server. SMTP di Core live tidak diaktifkan.
- **31, 40–41, 46:** layar perangkat menautkan impor file nyata. Challenges, live location, dan web companion sekarang memiliki rute dan state belum tersedia, bukan peserta, kontak atau data sinkronisasi demo. Entri manual native menerima jarak opsional yang dimasukkan pengguna dan tidak membuat split atau titik GPS.

**Bukti lanjutan:** typecheck, 53 tes mobile dan 17 Playwright pivot lulus. Metro pengembangan menyajikan bundle Android dengan perubahan dan origin Core live. Tablet terputus dari ADB sebelum UI baru bisa diperiksa; status ini bukan persetujuan 1:1 untuk semua layar dan bukan rilis APK.

**Sambungan tablet dipulihkan:** USB ADB dan reverse Metro `8081` aktif kembali. Development build membuka Home yang sudah login; tombol forecast, Plan, Record, dan empat tab terlihat di hierarki Android. Saat pemeriksaan layar berikutnya dimulai, Chrome kembali berada di depan. Belum ada pengujian Record aktif, jeda, atau simpan pada bundle baru, dan tidak ada rekaman yang dimulai selama pemeriksaan ini.

**QA tablet berikutnya:** setelah AERIVA kembali di depan, Samsung SM-X706B membuka Weather & air dengan prakiraan live, Record → Walk dengan tombol Start brisk walking, dan Training calendar dengan ringkasan minggu. Satu draf durasi-only dibuat untuk memeriksa angka aktif, Pause/Resume, tab Air & Forecast / Splits, review Save activity, dan konfirmasi Discard. Draf QA dibuang tanpa menyimpan ke History; buka ulang Record menampilkan persiapan normal. QA ini belum memeriksa rekaman GPS bergerak, lock-screen, atau share sheet native.

## Tindak lanjut: Plan activity

Sebelumnya **Home → Plan** langsung membuka formulir manual. Sesuai Expo prototype, layar utama sekarang menampilkan strip tujuh hari WIB, satu kartu untuk aktivitas/durasi/area, tiga rekomendasi bila cakupan cukup, detail skor, akses Saved plans, dan tombol Save plan yang tetap di bawah. **Check another time** membuka formulir manual dan pembanding waktu; tetap bisa dipakai ketika prakiraan belum lengkap. Detail rencana memiliki konfirmasi hapus tersendiri.

Typecheck dan 20 tes Playwright pivot lulus, termasuk penyimpanan/penghapusan dalam fixture di 320/390/430 px. Struktur diperiksa terhadap tangkapan Expo prototype. Planner utama telah tampil di tablet dengan rekomendasi dari Core live. Satu rencana QA **Brisk walking, 10 Desember, 17.00–17.45 WIB** tersimpan saat tap otomatis pada target yang belum digulir masuk ke area terlihat. Penghapusannya belum terverifikasi, dan perubahan terakhir ke layar konfirmasi ditahan dari Metro karena layanan rekaman GPS tablet aktif.

## Tindak lanjut: Activity dan detail aktivitas

- **28, 54:** kartu Monthly distance mengikuti referensi, termasuk legenda grafik dan garis target jika pemilik sudah menetapkan target bulanan. Riwayat memakai tanggal/ikon privat dan tiga metrik yang sejajar; state kosong menampilkan Record, Log manually, serta Devices & imports.
- **06:** detail menampilkan header kompak, peta jika ada jejak, hero jarak, tiga metrik, Air quality tracking, lalu Splits, Comfort check-in, dan Share. Utilitas tambahan ada di Activity options. Tile online untuk rute privat tetap opt-in. Avg AQI hanya berasal dari estimasi sesi yang diminta pengguna dan lolos cakupan; prakiraan area saat mulai ditampilkan terpisah. Estimasi dan target disimpan per pemilik di jurnal lokal.
- **Verifikasi:** 55 tes mobile, 20 Playwright, dan typecheck lulus. Perbandingan visual pada 320/390/430 px memakai fixture terisolasi. Setelah rekaman GPS tablet berhenti, bundle baru disinkronkan dan layar Activity serta detail satu aktivitas privat yang sudah ada berhasil dibuka. Tidak ada rekaman atau aktivitas baru yang disimpan saat pemeriksaan ini. Rencana QA dari pengujian Plan activity juga sudah dihapus; Saved plans kembali kosong.

## Tindak lanjut: Show detail saat merekam dan interaksi peta

- **Air & Forecast:** bottom sheet menampilkan prakiraan awal, jam-jam berikutnya dari Core (US AQI, suhu terasa, peluang hujan), dan status bahwa tren sesi tidak diukur langsung. Prakiraan bisa diperbarui untuk titik publik yang dipilih sebelum mulai; posisi dari jejak rekaman tidak digunakan.
- **Splits:** ringkasan pace/speed, jarak, dan lap diikuti bar untuk kilometer yang tercatat. AQI tiap split kosong selama perekaman; tidak ada split contoh.
- **Peta:** tombol `+`/`−` dan pinch tetap bekerja untuk jejak lokal tanpa mengaktifkan tile online selama rekaman. Peta penuh web mendukung roda mouse. Pencarian Home langsung menampilkan saran Photon/OpenStreetMap di Indonesia dan area referensi, termasuk `sub` → Surabaya; memilih hasil memperbarui pusat peta dan lokasi prakiraan. Pencarian tidak meminta GPS.
- **Bukti:** typecheck, 57 unit test dan 22 Playwright lulus; panel rekaman juga dicek dengan fixture terisolasi pada 320/390/430 px. Tablet menguji tombol zoom dan saran live **Surabaya, Gubeng** serta **Subang, Jawa Barat, Indonesia**, tanpa memilih lokasi. Bundle dev disinkronkan setelah GPS berhenti. Tablet masih memiliki draft di tahap review, sehingga draft dipertahankan dan panel saat merekam belum diuji ulang di perangkat.
