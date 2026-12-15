# Bahasa domain AERIVA

Istilah untuk perekaman olahraga, konteks lingkungan, dan berbagi hasil aktivitas. Rancangan lengkap ada di [DDD](../docs/aeriva_ddd.md) dan [PRD](../docs/PRD-AERIVA.md).

## Perekaman dan latihan

**Sesi Rekaman**:
Proses yang sedang berlangsung sejak pengguna mulai merekam hingga selesai, dibuang, atau terputus. Belum tentu menghasilkan Aktivitas tersimpan.

**Aktivitas**:
Catatan olahraga tersimpan yang berasal dari rekaman, impor perangkat, atau entri manual. Sebuah Aktivitas tidak harus memiliki Jejak GPS.
_Avoid_: Acara, reservasi, sesi live

**Jejak GPS**:
Rangkaian lokasi dan waktu yang benar-benar diterima selama Aktivitas beserta bagian yang tidak terekam. Tidak sama dengan rute yang ingin ditempuh.
_Avoid_: Rute Rencana, jalur hasil prakiraan

**Rute Rencana**:
Jalur yang dipilih atau dirancang untuk ditempuh. Rute Rencana bukan bukti bahwa atlet telah melewatinya.

**Rencana Aktivitas**:
Niat untuk berolahraga pada area, waktu dan durasi tertentu, dengan Rute Rencana opsional. Penyimpanan rencana bukan bukti aktivitas telah dilakukan.

**Lap**:
Penanda batas bagian sesi yang ditambahkan pengguna atau perangkat.

**Split**:
Ringkasan performa yang dihitung untuk interval jarak atau waktu yang datanya memenuhi syarat. Split tidak harus bertepatan dengan Lap.

**Target Race**:
Tujuan latihan yang terkait referensi acara. Menyimpan target tidak berarti sudah mendaftar atau hadir.

**Hasil Segmen**:
Waktu yang dihitung dari Aktivitas yang memenuhi aturan pencocokan suatu segmen. Hasil pribadi tidak selalu layak untuk papan peringkat publik.

## Lingkungan

**Estimasi Lingkungan**:
Nilai indikator dari sumber untuk suatu area dan waktu, dengan ketelitian, sumber, dan satuannya. Bukan pengukuran kondisi tepat di tubuh seseorang.
_Avoid_: AQI yang diukur GPS, dosis pribadi

**Snapshot Prakiraan**:
Salinan prakiraan sebagaimana tersedia saat suatu keputusan atau kegiatan berlangsung. Berbeda dari Estimasi Arsip yang dibuka setelahnya.

**Estimasi Arsip**:
Data lingkungan untuk waktu lampau dari penyedia arsip, dengan jenis data dan sumber yang diketahui. Tidak boleh diganti dengan prakiraan saat ini.

**Cakupan Udara**:
Bagian durasi aktif yang memiliki Estimasi Lingkungan sah untuk satu indikator. Bagian tanpa data tetap tidak diketahui, bukan dianggap udara baik.

**Comfort Check-in**:
Penilaian pengguna tentang bagaimana sebuah Aktivitas terasa. Bukan diagnosis atau bukti bahwa suatu indikator menyebabkan keluhan.

## Penemuan dan publikasi

**Acara Publik**:
Acara yang dipublikasikan penyelenggara di LocalLoop, dengan waktu dan lokasi bila tersedia. Acara bukan Aktivitas pengguna.

**Snapshot Slot**:
Status ketersediaan fasilitas atau unit CourtSlot pada saat dicek, untuk rentang yang ditentukan. Bukan konfirmasi pemesanan.

**Publikasi Aktivitas**:
Bagian dari Aktivitas yang sengaja dibagikan kepada audiens yang diizinkan. Publikasi tidak memberikan akses ke catatan privat pemilik.

**Kartu Aktivitas**:
Ringkasan siap dibagikan yang dapat memuat statistik dan estimasi udara yang disetujui, tetapi tidak memuat Jejak GPS mentah, sensor, atau Comfort Check-in.

**Sesi Berbagi Live**:
Izin sementara dan dapat dicabut bagi penerima untuk melihat posisi terakhir selama olahraga. Berbeda dari Publikasi Aktivitas setelah selesai.
