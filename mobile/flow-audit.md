# Audit alur AERIVA.pen

Sumber: `AERIVA.pen`, Flow 01–08 (19 papan). Impor menghasilkan 81 frame 390 px dan enam aset gambar. Frame, token, dan aset identik dengan impor sebelumnya; perubahan ada pada navigasi dan data yang mengisi frame. Jika punya berkas sumber dan aset Pen, jalankan `python scripts/import-pen.py /path/to/AERIVA.pen` dari folder `mobile`.

| Flow | Alur di aplikasi | Batas saat ini |
| --- | --- | --- |
| 01 | Splash Android → login atau daftar → Home atau onboarding; sesi dari Core JWT. | Forgot password ada di desain sebagai Release 1.1. Core belum memiliki API pemulihan sandi. |
| 02 | Lokasi manual/GPS → sensitivitas → aktivitas → jam commute → ringkasan → Home. | GPS memilih distrik yang didukung, bukan menyimpan koordinat pengguna. Preferensi disimpan per akun di perangkat. |
| 03A, 03A.1 | Home/Upcoming → pilih aktivitas, tanggal, area dan durasi → rekomendasi atau jam manual → simpan/edit → Upcoming. | Skor memakai forecast per jam; rencana manual bisa disimpan tanpa skor. |
| 03B, 03C, 03H | Log dari rencana atau manual → isi jam aktual, tanggal, dan area → simpan → Logged; kalender memfilter sesi. | Peta merupakan referensi visual; pencarian/konfirmasi hanya mencakup distrik yang didukung. |
| 03D, 03E, 03F, 03F.1 | Logged → detail → tambah/edit/hapus check-in; Insights menampilkan 30 hari dan riwayat per aktivitas. | Tidak ada kondisi historis dari Core untuk waktu sesi. Tidak membuat skor, paparan, atau korelasi dari data contoh. |
| 03G | Upcoming → Plan → Weekly routine → simpan hari dan jam → Upcoming; log atau lewati satu kemunculan. | Jadwal dan pengecualian hanya disimpan di perangkat. |
| 04A, 04B | Pemilih aktivitas, faktor skor dan penjelasan → Gear up; centang, sembunyikan, dan pulihkan item. | Checklist adalah panduan persiapan, bukan jaminan keamanan aktivitas. |
| 05A, 05B | Home → rain/commute atau detail indikator; simpan jam commute dan lihat perbandingan dengan forecast. | Peringatan BMKG terpisah dari peluang hujan; rekomendasi tidak menilai lalu lintas. |
| 06 | Fasilitas publik dan ketersediaan CourtSlot → penilaian kondisi slot AERIVA; Discover membuka artikel dan sumber yang dipilih. | Tidak membuat reservasi. Referensi kesehatan terpisah dan berupa contoh. |
| 07 | Profil/personalisation → simpan nama tampilan, lokasi, preferensi; pengaturan → ekspor/hapus data lokal dan logout. | Belum ada perubahan akun/foto online, hapus akun, notifikasi terjadwal, atau widget Android. |
| 08 | Tampilan mengganti data contoh dengan status data kosong, gagal, usang, izin lokasi ditolak, sesi tidak valid, atau kondisi historis tidak tersedia. | Varian visual lain tetap bisa dirender di mode pratinjau; render saja bukan bukti navigasi. Izin dan perilaku Android perlu diuji pada perangkat. |

Rencana, rutinitas, sesi, check-in, dan preferensi tidak disinkronkan lintas perangkat. Suite Playwright mode live menggunakan respons HTTP tiruan; bukan pengujian Core/CourtSlot produksi.

## Pemeriksaan panel dan layar kecil

- Dua belas panel Pen (aktivitas, jam, skor, kalender, tipe rencana, check-in, dan konfirmasi hapus) mengikuti tepi bawah atau pusat viewport. Konten panel bisa digulir tanpa menutupi judul atau tombol tutup.
- Tes browser mengukur panel pada 320×568 dan mengecek kontrol di semua 81 frame pada ukuran tersebut. Alur dari tombol pembuka juga menguji fokus keyboard, Escape, klik area luar, validasi waktu, serta pilihan area dari pencarian.
- Perilaku keyboard layar sentuh dan panel pada perangkat Android fisik belum diverifikasi.
