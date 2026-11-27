# Aeriva Mobile

Frontend React Native + Expo berdasarkan frame **AERIVA** dalam `AERIVA.pen` dan ekspor HTML/Tailwind yang diberikan. Board referensi Apple Fitness/Mobbin tidak diimpor.

## Jalankan

Gunakan Node.js yang didukung Expo SDK 58. Di folder `mobile`, jalankan:

```sh
npm ci
npx expo start
```

Pasang Expo Go yang sesuai dengan SDK 58 di Android, sambungkan ponsel dan komputer ke jaringan yang sama, lalu pindai kode QR. Jika jaringan lokal tidak terhubung, coba `npx expo start --tunnel`. Lihat [panduan versi Expo Go](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/). Untuk pratinjau browser, jalankan `npm run web`.

## Coba alur

1. **Log in / Create account**: form terisi data demo `rani@aeriva.app`, kata sandi `Aeriva24`. Login masih membuka profil lokal; kata sandi tidak diverifikasi server, disimpan, atau dikirim.
2. Selesaikan onboarding untuk membuka **Home, Activities, Facilities, Discover, Profile**. Bahasa, angka, tanggal contoh, tata letak, ilustrasi, dan warna mengikuti desain berbahasa Inggris.
3. **Home → Plan activity**: pilih aktivitas, buka penjelasan skor atau **Check another time**, lalu **Save plan**. Rencana disimpan di perangkat. **Activities → Plan → Weekly routine** menyimpan jadwal mingguan.
4. **Activities → Logged → Log**: isi waktu sesi, simpan, buka detail, lalu isi atau ubah comfort check-in. Validasi menolak waktu selesai sebelum mulai dan sesi bertumpuk.
5. **Facilities** menyediakan pencarian dan filter. **Discover**, pengaturan profil, personalisasi, checklist perlengkapan, dan preferensi aplikasi mengikuti komponen sumber desain.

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
python scripts/import-export.py /path/to/export.html
python scripts/instance-fonts.py
```

Pembuatan font memerlukan `fonttools`. Proses impor tidak dibutuhkan untuk menjalankan aplikasi karena hasilnya sudah disertakan. Impor HTML juga membuat frame referensi sementara di `.expo/visual-reference` untuk pembandingan; file sumber tidak diubah.

## Batas implementasi

Nilai prakiraan, skor, grafik, artikel, direktori fasilitas, dan tanggal September 2026 adalah contoh dari desain; bukan data lingkungan langsung atau hasil analisis pribadi. Perubahan rencana, sesi, check-in, dan preferensi disimpan lokal. Backend STB, autentikasi server, dan API dua kelompok lain belum dihubungkan. Pengiriman notifikasi OS, widget Android yang bisa dipasang, GPS/geocoding langsung, pemulihan email, dan penghapusan akun server memerlukan integrasi berikutnya. Layout 81 frame tersedia untuk ditinjau, termasuk keadaan loading, error, offline, dan konfirmasi; tidak berarti semua layanan eksternalnya sudah aktif.

## Verifikasi

```sh
npm run typecheck
npm test
node --test ../mobile-rules/activity-planning.test.mjs
npm run test:ui
```

Tes UI memakai Playwright (Microsoft Edge pada Windows; Chromium pada sistem lain). Tes memeriksa geometri navbar/Home pada 390×844, penyimpanan rencana, koreksi waktu sesi dan check-in, pencarian fasilitas, serta render seluruh frame tanpa error runtime. Di browser, `/?screen=I4T1y` membuka Home; ID lain tersedia di `screens.json`.

Pratinjau dan screenshot web tidak menggantikan uji Expo Go pada HP. Jalankan juga bundel native dengan `npx expo export --platform android --output-dir dist` dan uji QR Expo Go pada perangkat.
