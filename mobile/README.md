# Aeriva Mobile

Frontend Android-first untuk melihat kondisi lingkungan dan merencanakan aktivitas luar ruang.

## Jalankan

Gunakan Node.js 22.13 atau lebih baru yang didukung Expo SDK 58.

```sh
npm ci
npm run web
```

Untuk Android, jalankan `npm run android` dengan emulator atau perangkat Android yang sudah disiapkan untuk pengembangan Expo.

## Coba alur

1. Pilih **Buat akun** atau **Masuk**. Gunakan email fiktif seperti `rani@example.org` dan kata sandi uji minimal delapan karakter. Form hanya memvalidasi input dan membuka profil lokal; kata sandi tidak diverifikasi, disimpan, atau dikirim. Jangan masukkan data pribadi.
2. Selesaikan pengaturan awal untuk melihat **Beranda**, **Jurnal**, **Faskes**, **Edukasi**, dan **Profil**. Prakiraan 48 jam, skor aktivitas, rekomendasi waktu, perjalanan, dan perlengkapan menggunakan data lokal untuk Bandung, Jakarta, dan Yogyakarta.
3. Di **Jurnal**, catat sesi lampau atau gunakan timer, lalu isi check-in. Catatan, preferensi, dan sesi lokal tetap ada setelah aplikasi dibuka ulang. Data jurnal tidak disinkronkan. Riwayat sesi dibatasi 90 hari.
4. **Pola kenyamanan** memerlukan minimal 14 check-in, setidaknya 4 di setiap kelompok kondisi, dan selisih rasio “Kurang nyaman” minimal 25 poin persentase. Insight menyebutkan ukuran kedua kelompok. Adaptasi skor bersifat opt-in.

### Batas implementasi lokal

| Fitur | Yang bisa dicoba | Belum terhubung |
| --- | --- | --- |
| F-01–F-05, F-12, F-15 | Pembukaan, daftar/masuk/keluar, profil, onboarding, lokasi manual atau lokasi perangkat untuk tiga kota, dan formulir pemulihan | Autentikasi server, sesi aman, dan pengiriman email pemulihan |
| F-06–F-10, F-13, F-18–F-19 | Prakiraan, detail, insight, cache lokal, Mode B, rekomendasi, skor dan perlengkapan | Data langsung, nowcast resolusi tinggi, peringatan BMKG, dan validasi ambang |
| F-11, F-14 | Direktori faskes lokal, filter, petunjuk arah, artikel, dan referensi bacaan | Data faskes terkini, jarak terverifikasi, dan API mitra |
| F-16, F-20 | Pengaturan dan pratinjau notifikasi serta widget | Pengiriman notifikasi OS, widget Android yang dapat dipasang, dan pembaruan latar belakang |
| F-17, F-21–F-22 | Jurnal, timer, estimasi paparan per meter dan sesi, check-in, pola, dan penghapusan data | Persentase anggaran paparan sampai acuan rujukan divalidasi |

Backend STB dan API kelompok lain belum dihubungkan. Prakiraan lokal bukan kondisi aktual; catatan sesi menggunakan data tersebut untuk memperagakan perhitungan, bukan mengukur paparan pribadi.

```sh
npm run typecheck
npm test
node --test ../mobile-rules/activity-planning.test.mjs
```
