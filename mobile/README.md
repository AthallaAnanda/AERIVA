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

1. **Log in / Create account**: masuk dengan akun AERIVA di layanan atau buat akun baru. Pendaftaran memerlukan kata sandi minimal 12 karakter. Token sesi hanya berada di memori dan pengguna perlu masuk kembali setelah aplikasi dibuka ulang.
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

Autentikasi, kartu dan grafik prakiraan asli pada Home, serta detail kualitas udara, suhu terasa, UV, dan hujan menggunakan API AERIVA. Grafik memakai nilai per jam; dua batang setengah jam mewakili nilai satu jam yang sama. Data yang tidak tersedia ditampilkan sebagai tanda kosong, termasuk indikator polutan yang tidak dikirim server. Peringatan resmi mengikuti status BMKG. Tanggal mengikuti zona waktu perangkat dan aplikasi memperbarui hari saat perangkat aktif melewati tengah malam. Lokasi dapat menggunakan GPS dengan izin pengguna, pencarian alamat dari layanan perangkat, atau pemilihan titik pada peta OpenFreeMap. Peta memerlukan jaringan; Android dan Expo Go tetap harus diuji langsung. Lokasi awal Kebayoran Baru adalah titik perkiraan sampai pengguna memilih lokasi lain. Koordinat lokasi utama disimpan pada preferensi akun dan dipakai untuk mengambil prakiraan; koordinat untuk rencana atau sesi disimpan bersama catatan tersebut. Pilihan lokasi rencana atau sesi tidak mengubah lokasi utama. Skor, sebagian grafik insight, artikel, dan direktori fasilitas kesehatan masih contoh dari desain. Rencana, sesi, check-in, dan preferensi disimpan di perangkat serta disinkronkan ke data akun pada server. Data lokal lama dikirim ketika data server untuk akun itu belum ada; apabila keduanya berbeda dan belum pernah disinkronkan, aplikasi menghentikan proses tanpa menimpa salah satunya. Konflik atau gangguan jaringan ditampilkan kepada pengguna, dan data lokal dipertahankan. Proses login dan sinkronisasi nyata tetap perlu diuji di HP. Komponen integrasi mitra masih tersedia dalam kode tetapi tidak ditampilkan pada layar Facilities dan Discover agar mempertahankan desain asli; layanan perantaranya belum dikonfigurasi atau diuji dengan mitra. Pengiriman notifikasi OS, widget Android, pemulihan email, dan penghapusan akun server memerlukan integrasi berikutnya.

## Konfigurasi integrasi mitra

Setel `EXPO_PUBLIC_INTEGRATION_URL` ke URL HTTPS layanan integrasi yang berjalan di luar STB, lalu mulai ulang Expo. Nilai ini adalah alamat publik, bukan API key. Key LocalLoop dan CourtSlot hanya dikonfigurasi pada server integrasi; lihat `integration/README.txt`. Tanpa URL yang valid, aplikasi menampilkan status layanan belum dikonfigurasi.

Peta OpenStreetMap tampil untuk acara atau fasilitas mitra ketika koordinat WGS84 tersedia. Bila tidak tersedia, aplikasi menampilkan keterangannya dan tidak menebak lokasi dari alamat teks. Fasilitas kesehatan contoh pada desain belum terhubung ke data lokasi nyata. Peta memerlukan jaringan; pemuatan dan tampilan tetap perlu diuji pada perangkat.

## Verifikasi

```sh
npm run typecheck
npm test
node --test ../mobile-rules/activity-planning.test.mjs
npm run test:ui
```

Tes UI memakai Playwright (Microsoft Edge pada Windows; Chromium pada sistem lain). Tes memeriksa geometri navbar/Home pada 390×844, penyimpanan rencana, koreksi waktu sesi dan check-in, pencarian fasilitas, serta render seluruh frame tanpa error runtime. Di browser, `/?screen=I4T1y` membuka Home; ID lain tersedia di `screens.json`.

Pratinjau dan screenshot web tidak menggantikan uji Expo Go pada HP. Jalankan juga bundel native dengan `npx expo export --platform android --output-dir dist` dan uji QR Expo Go pada perangkat.
