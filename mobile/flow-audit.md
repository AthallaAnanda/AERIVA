# Audit alur AERIVA.pen

Sumber: `AERIVA.pen`, Flow 01–08 (19 papan). Impor menghasilkan 81 frame 390 px dan enam aset gambar. Frame, token, dan aset identik dengan impor sebelumnya; perubahan ada pada navigasi dan data yang mengisi frame. Jika punya berkas sumber dan aset Pen, jalankan `python scripts/import-pen.py /path/to/AERIVA.pen` dari folder `mobile`.

| Flow | Alur di aplikasi | Batas saat ini |
| --- | --- | --- |
| 01 | Splash Android → login atau daftar → Home atau onboarding; sesi dari Core JWT. | Forgot password ada di desain sebagai Release 1.1. Core belum memiliki API pemulihan sandi. |
| 02 | Lokasi manual/GPS → sensitivitas → aktivitas → jam commute → ringkasan → Home. | GPS memakai koordinat perangkat untuk prakiraan. Pilihan disimpan per akun di perangkat; lokasi rencana tersimpan terpisah. |
| 03A, 03A.1 | Home/Upcoming → pilih aktivitas, tanggal, area dan durasi → rekomendasi atau jam manual → simpan/edit → Upcoming. | Skor memakai forecast per jam; rencana manual bisa disimpan tanpa skor. |
| 03B, 03C, 03H | Log dari rencana atau manual → isi jam aktual, tanggal, dan area → simpan → Logged; kalender memfilter sesi. | Peta referensi bisa digeser dan diperbesar. Area tetap dipilih lewat GPS atau pencarian distrik; log hanya menyimpan nama area. |
| 03D, 03E, 03F, 03F.1 | Logged → detail → tambah/edit/hapus check-in; Insights menampilkan 30 hari dan riwayat per aktivitas. | Tidak ada kondisi historis dari Core untuk waktu sesi. Tidak membuat skor, paparan, atau korelasi dari data contoh. |
| 03G | Upcoming → Plan → Weekly routine → simpan hari dan jam → Upcoming; log atau lewati satu kemunculan. | Jadwal dan pengecualian hanya disimpan di perangkat. |
| 04A, 04B | Pemilih aktivitas, faktor skor dan penjelasan → Gear up; centang, sembunyikan, dan pulihkan item. | Checklist adalah panduan persiapan, bukan jaminan keamanan aktivitas. |
| 05A, 05B | Home → rain/commute atau detail indikator; pilih rentang commute WIB dari dropdown dan lihat perbandingan dengan forecast. | Peringatan BMKG terpisah dari peluang hujan; rekomendasi tidak menilai lalu lintas. |
| 06 | Fasilitas publik dan ketersediaan CourtSlot → penilaian kondisi slot AERIVA; Discover membuka artikel dan sumber yang dipilih. | Tidak membuat reservasi. Referensi kesehatan terpisah dan berupa contoh. |
| 07 | Profil/personalisation → simpan nama tampilan, lokasi, preferensi; pengaturan → ekspor/hapus data lokal dan logout. | Belum ada perubahan akun/foto online, hapus akun, notifikasi terjadwal, atau widget Android. |
| 08 | Tampilan mengganti data contoh dengan status data kosong, gagal, usang, izin lokasi ditolak, sesi tidak valid, atau kondisi historis tidak tersedia. | Varian visual lain tetap bisa dirender di mode pratinjau; render saja bukan bukti navigasi. Izin dan perilaku Android perlu diuji pada perangkat. |

Rencana, rutinitas, sesi, check-in, dan preferensi tidak disinkronkan lintas perangkat. Suite Playwright mode live menggunakan respons HTTP tiruan; bukan pengujian Core/CourtSlot produksi.

## Pemeriksaan panel dan layar kecil

- Dua belas panel Pen (aktivitas, jam, skor, kalender, tipe rencana, check-in, dan konfirmasi hapus) mengikuti tepi bawah atau pusat viewport. Konten panel bisa digulir tanpa menutupi judul atau tombol tutup.
- Tes browser mengecek kontrol dan posisi tab bawah di semua 81 frame pada 320×568 dan 390×844. Tes panel pada 320×568 mengecek posisi, jangkauan tombol, fokus keyboard, Escape, klik area luar, dan validasi waktu.
- Tes tambahan mencakup tab yang tetap di tempat saat konten digulir, slot custom tanpa duplikat, pencarian distrik, judul artikel tanpa pengulangan, alamat panjang, dan kartu widget yang turun ke baris baru.
- Perilaku keyboard layar sentuh dan panel pada perangkat Android fisik belum diverifikasi.

## Audit end-to-end 19 papan Pen

Impor ulang `design/AERIVA.pen` di direktori sementara menghasilkan 81 frame, token, dan enam aset gambar yang identik dengan aplikasi. Pengecekan frame pada 320×568 dan 390×844 mengukur posisi kontrol dan mendeteksi kegagalan render; bukan perbandingan piksel. Pengujian alur masuk lewat UI dan memakai respons API tiruan serta penyimpanan lokal sungguhan di browser.

| Papan | Alur yang diverifikasi | Selisih atau batas |
| --- | --- | --- |
| 01 · Akun | Daftar, login gagal, login berhasil, kata sandi tidak terisi setelah reload, logout. | Splash dirender di browser; transisi splash Android dan pengiriman reset password tidak diuji. Reset belum terhubung. |
| 02 · Onboarding | Izin GPS ditolak → distrik manual → sensitivitas → aktivitas → dropdown commute → ringkasan → login ulang. | GPS memakai koordinat simulasi saat menguji izin sukses. |
| 03A · Rencana aktivitas | Home → aktivitas → area → alternatif waktu tersedia → simpan → Upcoming → buka dan edit. | Data berasal dari forecast tiruan, bukan jam dan skor sampel Pen. |
| 03A.1 · Waktu custom | Buka panel, tolak jam tidak valid, pilih jam lain, bandingkan skor rekomendasi `100/100` dengan skor custom `70/100`, simpan dari jam terpilih. | Skor ditiadakan jika forecast tidak lengkap; tidak ada skor karangan untuk menggantinya. |
| 03B · Log dari rencana | Upcoming → buka rencana Cycling → Log session → waktu awal terisi → simpan dengan `planId` dan area yang benar. | Kondisi historis tidak tersedia. |
| 03C · Log manual | Logged → pilih bulan/tanggal, ganti area, simpan sesi; jam tidak valid bisa dikoreksi sebelum menyimpan. | Kalender enam baris muat di 320×400. Pada 320×300 baris terakhir terjangkau dengan gulir dan tombol tutup tetap terlihat. |
| 03D · Detail sesi | Buka sesi hasil simpan; detail menunjukkan kondisi tidak tersedia, bukan kondisi sampel. | Data historis belum terhubung. Frame teks lebih besar diuji render, bukan ukuran font sistem di HP. |
| 03E · Isi check-in | Dari detail sesi pilih respons dan simpan; sesi terhubung dengan respons yang benar. | Skor kondisi historis tidak dibuat dari respons. |
| 03F · Insights | Logged → Activity insights menampilkan ringkasan Cycling dan cakupan check-in dari sesi yang baru disimpan. | Distribusi pola dibanding keadaan historis belum tersedia. |
| 03F.1 · Kelola check-in | Insights → View sessions → buka sesi → edit → konfirmasi hapus → aksi tambah tersedia lagi. | Validasi dilakukan terhadap data lokal. |
| 03G · Rutinitas | Buat rutinitas mingguan; lewati satu kejadian, jadwal berikutnya tetap ada. | Tidak disinkronkan lintas perangkat. |
| 03H · Area sesi | Log manual → peta bisa digeser/diperbesar → pencarian distrik → konfirmasi → simpan nama area. | Drag tidak memilih lokasi; zoom lewat pinch diuji terpisah. |
| 04A · Opsi perencanaan | Pemilih aktivitas, rincian faktor, penjelasan metode, tombol tutup dan kembali ke rencana. | Contoh metode pada Pen tetap ilustrasi, terpisah dari skor rencana. |
| 04B · Perlengkapan | Prepare gear → centang botol → sembunyikan → tampilkan lagi. Jumlah barang dan centang ikut diperbarui. | Tidak menilai keselamatan atau menjamin kondisi lokasi. |
| 05A · Hujan dan commute | Home → Rain & commute → ubah jam WIB, tolak rentang terbalik, batalkan draft, simpan → rekomendasi hujan dan peringatan BMKG. | Tidak mengevaluasi lalu lintas; peringatan resmi diuji dengan respons tiruan. |
| 05B · Detail indikator | Buka Air, Heat, UV, dan Rain dari Home; ganti tanggal, periksa bacaan dan data yang hilang. | Produk menggunakan forecast per jam; sebagian label node Pen masih menyebut setengah jam. |
| 06 · Fasilitas dan panduan | Filter fasilitas referensi, buka CourtSlot dan slot, coba lagi setelah error, serta buka artikel Discover beserta tautan sumbernya. | Referensi kesehatan berupa contoh, CourtSlot bukan reservasi. Isi situs sumber eksternal tidak diuji. |
| 07 · Profil dan pengaturan | Edit nama lokal, simpan preferensi haptics, ekspor JSON, batalkan/hapus check-in tanpa menghapus sesi, dan logout. Buka layar notifikasi dan widget. | Perubahan akun online, penghapusan akun, notifikasi terjadwal, dan widget OS belum terhubung. |
| 08 · Kondisi alternatif | Data lama tidak dipakai untuk tanggal lain, kegagalan forecast bisa dicoba ulang, BMKG tidak tersedia, GPS ditolak, jam tidak valid, dan daftar kosong diperiksa. | Tidak semua frame alternatif merupakan rute tersendiri: beberapa dirender sebagai keadaan di layar utama; mode offline OS belum diuji. |

Perbaikan kalender: tanggal ditampilkan dan disimpan pada alur yang benar (filter Logged atau formulir sesi); penutupan tanpa memilih tidak mengganti tanggal, tanggal masa depan dinonaktifkan, dan tata letak rapat hanya dipakai ketika tinggi layar terbatas.

Hasil: 16 tes UI desain, 10 tes E2E dengan HTTP tiruan, 21 tes unit/aturan mobile, 21 tes backend lokal, typecheck, dan ekspor bundel Android lulus. Pengujian ini tidak mencakup API produksi, perilaku native di HP, atau seluruh kemungkinan urutan interaksi pada 81 frame.

## Tindak lanjut audit

Tabel di atas mencatat kondisi saat audit kalender. Perubahan berikutnya menambahkan:

| Temuan | Perubahan | Verifikasi yang masih diperlukan |
| --- | --- | --- |
| Reset kata sandi | Form mengirim permintaan ke Core. Tautan HTTPS berlaku 30 menit, hanya bisa dipakai sekali, dan mengakhiri sesi lama setelah berhasil. Respons permintaan sama untuk email yang ada dan tidak ada. | Tests Core memakai pengirim email tiruan. SMTP produksi belum dikonfigurasi. |
| Profil dan penghapusan | Nama tersimpan online. Hapus akun memerlukan kata sandi; data lokal dilepaskan, bukan langsung dihapus, dan bisa dibersihkan secara terpisah. | Email dan foto akun belum dapat diubah. Uji pemutakhiran Core pada basis data staging sebelum deploy. |
| Kondisi sesi | Detail membaca estimasi arsip suhu terasa dan hujan per jam untuk distrik yang dikenali, hanya untuk waktu sesi yang telah lewat. Tidak menyimpan koordinat sesi baru atau menebak posisi GPS. | Ketersediaan arsip bergantung sumber; AQI, UV, dan pencocokan historis untuk Insights belum tersedia. |
| Notifikasi | Reminder lokal WIB dari jam ringkasan, rencana, dan prakiraan hujan terakhir; mengikuti izin, quiet hours, dan maksimal satu per jenis per hari. | Android dapat menunda alarm. Belum ada push berbasis perubahan forecast saat aplikasi ditutup. |
| Widget | Receiver Android Small/Medium, snapshot Home tanpa token atau GPS, jam pembaruan dan status data lama, pilihan tampilkan lokasi. | Expo prebuild mendaftarkan receiver; pemasangan di launcher dan render aktual perlu perangkat. |

Untuk SMTP, isi `RESET_PUBLIC_ORIGIN` (origin HTTPS milik Core), `RESET_FROM`, `RESET_SMTP_HOST`, `RESET_SMTP_PORT`, dan kredensial SMTP di konfigurasi server. Tanpa SMTP, mode live menampilkan layanan pemulihan tidak tersedia. Jangan taruh kredensial SMTP di aplikasi mobile.

### Fase 2.4 · LocalLoop dan rencana kunjungan

- **Discover → Jelajahi acara LocalLoop** membuka katalog acara published dan detail acara. Acara online tidak menawarkan outlook lokasi. Acara tanpa koordinat meminta distrik sebelum meminta penilaian.
- **Buat rencana kunjungan** meminta pilihan fasilitas dan satu slot CourtSlot. Integrator mengecek ulang slot yang sama dan meminta prakiraan pada koordinat fasilitas. Acara, slot, dan prakiraan tetap dibedakan jika salah satu sumber gagal. Tidak ada operasi pemesanan atau pendaftaran.
- Token login AERIVA dikirim ke integrator. API key partner tetap di konfigurasi integrator di luar STB. Tes browser memakai respons API tiruan; verifikasi tiga layanan lewat APK dan HTTPS merupakan Fase 2.5.
