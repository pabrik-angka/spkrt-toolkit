# Dashboard dan pemilih triwulan (desain disetujui user)

## Tujuan
Petugas lapangan langsung melihat progres pendataan dan tidak salah mengisi periode. (Tujuan ini pembacaan Planner; user tidak membantahnya.)

## Pendekatan
- Pemilih triwulan: (a) komponen sendiri 4 tombol dengan efek belah **(dipilih)**; (b) KokonutUI morphic-navbar: dibuat untuk Next.js, berupa tautan, tinggi 36 px, warna dipatok, bisa digeser; (c) toggle polos: tanpa efek belah yang diminta user.
- Periode saat dibuka: (A) selalu periode berjalan **(dipilih)**; (B) pilihan terakhir diingat: risiko salah isi.
- Urutan kerja: dashboard dulu **(dipilih)** atau format data dulu. Risiko pilihan: ekspor/impor diuji lagi saat T-081 mengubah format cadangan.

## T-077: navigasi dan pemilih triwulan
- Tombol Tw I-IV di Dashboard, tinggi >= 44 px, label terlihat "Triwulan", `aria-pressed`, tanpa geser, tanpa paket baru. Transisi CSS `transform` 200 ms, mati pada reduced motion.
- Saat aplikasi dibuka periode = `defaultTriwulan(sekarang)` (sebelum 2027: Tw I; sesudah 2027: Tw IV). Pilihan tidak disimpan. Periode tidak berubah sendiri selama aplikasi terbuka.
- Memilih periode di luar periode berjalan: dialog "Pindah ke Tw III?", "Periode berjalan: Tw I.", [Batal] [Ya, pilih]. Kembali ke periode berjalan tanpa dialog.
- Baris `nav-periode` di drawer dan pemilih `s-triwulan` di Keterangan ART dihapus. Teks periode di kepala drawer tetap.

## Tambahan review user atas T-077 (D-097, wajib dipertahankan T-078 dan T-084)
- Kepala drawer: "Triwulan <I-IV> 2027" di bawah nama aplikasi.
- Dashboard dengan triwulan aktif kosong: tombol Tambah RUTA di bawah keterangan kosong, rata kiri, >= 44 px, dialog yang sama dengan menu.
- Judul Keterangan ART, Dokumen LK, dan Dokumen S sticky di bawah header aplikasi.
- Status simpan `utama` berupa toast yang bisa ditutup; `cadangan` dan `gagal` tetap inline.
- Dokumen LK dan S: tombol Scan Dokumen membuka ScanDialog yang ada.

## T-078: kartu Ruta dan Cadangan
- Pakai `PeriodeDashboard` yang sudah ada; jangan membuat pemilih kedua. Kartu dirender sebagai isinya, menggantikan "Belum tersedia"; saat triwulan kosong tombol Tambah RUTA tetap di bawah isi itu, rata kiri.
- Kartu Ruta: "Ruta didata x dari 10" (ruta nomor 1-10 yang punya baris), bar progres menurut D-095 butir 1-4, jumlah error dan peringatan (tanpa yang `dicek`). Ketuk angka menampilkan ruta bermasalah; tiap baris membuka Ringkasan.
- Kartu Cadangan: `dash-export`, `dash-import`. Tombol Cadangan di drawer dihapus (D-092).
- Kartu muncul berurutan dengan Effect Animate UI: fade dan geser, tanpa blur, zoom, atau pantulan.
- Paket: `@animate-ui/react@2.5.1`, `motion@15.0.3` (versi exact). Ukuran bundle belum diukur; laporkan sebelum dan sesudah.

## T-079: kartu Jadwal
Kalender bulanan dan daftar acara di antara Ruta dan Cadangan. Komponen kalender direview menurut D-073 sebelum dipasang. Daftar kosong: "Tidak ada acara."

## Bukan tujuan
Mengganti komponen lain dengan Animate UI; mengubah format cadangan; halaman Bantuan (T-080).

## Urutan task
T-077, T-078, T-079, T-080, lalu T-041, T-081, T-085 s.d. T-088, T-042 s.d. T-047, T-082 s.d. T-084. Plan T-041 s.d. T-047 harus ditulis ulang untuk `src/` sebelum dikirim. Plan T-078 (Task 4 di plan 2026-12-29) diperbarui menurut dokumen ini sebelum handoff.

## Diserahkan ke Coder
Struktur internal komponen, nilai jarak efek belah, nama prop.
