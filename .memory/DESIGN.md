---
name: SPKRT Toolkit
description: Alat cari dan scan kode komoditas untuk petugas lapangan; mode terang dan gelap mengikuti perangkat atau pilihan petugas, berfokus pada kode dan halaman.
---

<!-- SEED: re-run /impeccable document (dengan persetujuan user) setelah ada kode untuk menangkap token dan komponen nyata. -->

## Overview

**Creative North Star: "Daftar rujukan yang rapi di tangan petugas."** Alat kerja (mode Operate), bukan etalase. Arah visual merujuk Sibaku: daftar polos tanpa kartu, kode menonjol berfont monospace, kata yang cocok ditebalkan. Pembedanya: status halaman selalu terlihat.

Berlaku untuk branch `migrasi-vite` (`D-059`, `D-069`); `main` masih memakai versi DaisyUI dokumen ini.

**Komponen:** ReUI (utama), shadcn (cadangan), KokonutUI (animasi). Aturan kerja dan urutan acuan ada di `.rules/ui.md`.

- Satu aksen (`primary`) untuk kode, tautan, dan chip; warna status dipisah dari aksen.
- Tanpa ilustrasi hero atau dekorasi.

## Colors

Token semantik bawaan shadcn/ReUI di `src/styles/index.css`: mode terang (`:root`) dan gelap (`.dark`). Tidak ada tema bernama. Bawaan mengikuti `prefers-color-scheme`; petugas dapat menggantinya lewat tombol matahari/bulan di header, pilihan tersimpan di `localStorage` (`spkrt-theme`). Nilai simpanan lama `sunset` dibaca gelap, `corporate` dibaca terang. `<meta name="color-scheme">` dan `<meta name="theme-color">` mengikuti mode aktif.

- **`primary`:** kode komoditas, tautan, chip aktif, tombol utama.
- **`background`, `card`, `muted`, `border`, `foreground`, `muted-foreground`:** latar, permukaan, garis, teks.
- **Status halaman (D-016):** Pasti = success, Rentang Kelas = warning, Rentang Kategori dan Tidak tercetak = netral.
- **Label tipe hasil cari (D-051):** `Kualitas` = success, `Komoditas` = warning; teks selalu ada.
- **Kontras:** teks kecil, termasuk kode, >= 4,5:1 di kedua mode. Bila kurang, sesuaikan nilai token di `index.css`, bukan warna lepas di komponen.
- **Pengecualian token (D-022, D-023, D-046):** `camera.png`, `search.png`, `mic.png` di `assets/icons/`. Ikon UI PNG lain butuh keputusan baru. Ikon aplikasi PWA (D-027) di luar aturan ini.

**The Token Rule.** Warna selalu lewat token; tanpa hex lepas atau hue baru di komponen.

**The Label Rule.** Status tidak pernah hanya warna; teks selalu ada.

**The Dual Mode Rule.** Tepat dua mode (terang, gelap).

## Typography

Sans sistem untuk teks (tanpa unduhan font); monospace untuk kode komoditas, nomor halaman, dan input cari. Huruf kode kelompok di daftar jelajah besar dan ringan. Font tambahan hanya bila ikut di-precache service worker. Ukuran mengikuti `.rules/ui.md`.

**The Code-First Rule.** Kode komoditas selalu lebih menonjol daripada namanya dan berwarna `primary`.

## Layout

Satu kolom, mobile-first. Target sentuh >= 44 px.

### Header dan navigasi (D-043, D-047, D-048, D-050)

- Header: tombol menu di kiri, judul "SPKRT Toolkit", badge Offline saat offline, tombol bulat cek database (`update-button`), dan pengalih mode.
- Navigasi: panel samping kiri (shadcn/ReUI `Sheet`). Atas: blok merek (ikon 32 px + nama) dengan pemisah. Menu tanpa padding dan tanpa radius: "Pencarian Kode" (bawaan, ikon lup), lalu kelompok collapse bawaan terbuka "Lembar Bantu" berisi "Dokumen LK" dan "Dokumen S" (menjorok, tanpa ikon). Membuka collapse tidak menutup panel samping. Teks item rata tengah vertikal. Panel isi disembunyikan tanpa dibongkar sehingga kueri bertahan.
- Kaki navigasi, rata tengah, berurutan: label "Versi {latest} tersedia", tombol "Update aplikasi" (`app-update-button`, lebar penuh, ikon unduh), kutipan "خَيْرُ النَّاسِ أَنْفَعُهُمْ لِلنَّاسِ" (`lang="ar"`, `dir="rtl"`), dan "SPKRT Toolkit {versi}" (tanpa nomor bila belum diketahui).
- Label dan tombol update tersembunyi bila tidak ada versi baru. Versi dicek paling sering sekali per jam saat online; gagal atau tanpa rilis berarti diam. Nomor versi hanya label rilis (D-045).
- Hasil cek database: toast `sonner` atas-tengah, satu per satu, hilang dalam 2000 ms, varian success/warning/error.

### Cari Kode

- Kotak cari menempel di atas dan selalu terlihat.
- Ikon kamera di dalam kotak cari, sisi kanan (D-022). Dengan `onScan` membuka Scan Dokumen; tanpanya hanya menampilkan "Scan Kamera segera hadir" sesaat tanpa menggeser daftar. Pada mode `onPick` ("Pilih manual") ikon kamera hilang (D-033, D-042).
- Tombol mikrofon (44 x 44 px, ikon 24 px, `aria-label="Cari dengan suara"`) di kiri kamera, atau di ujung kanan pada mode `onPick`. Ruang kanan input cukup agar tombol "x" bawaan peramban berada di kiri ikon (D-046, D-052).
- Suara: Web Speech API `id-ID`, hanya online. Pemakaian pertama menampilkan dialog info (`Alert`) dengan "Mulai bicara" dan "Batal" (`spkrt-voice-info`). Dialog rekam berupa sheet bawah 240 px: "Mendengarkan…" kiri atas; teks sementara satu baris berelipsis, `aria-live="polite"`; ikon mikrofon di tengah dengan satu indikator berdenyut (pengganti aura, hormati reduced motion); "Batal" kanan bawah. Hasil final mengisi kotak cari, menutup dialog, dan langsung mencari. Menutup dialog atau melepas halaman memanggil `abort()`.
- Hierarki dan hasil berupa daftar polos tanpa kartu (D-020).
- Hasil: baris kualitas (kode 10 digit, label `Kualitas`, komoditas | kualitas, LK dan S) di atas baris komoditas (label `Komoditas`, catatan "Cocok di kualitas: ...", LK dan S), urut kedekatan kata kunci, kata cocok ditebalkan. Ketuk membuka variasi kualitas komoditas induk; pada `onPick` baris kualitas punya tombol "Pilih". Daftar jelajah KELAS tanpa label tipe (D-051).
- Detail dan variasi kualitas: dialog, di ponsel berupa sheet bawah (pegangan visual saja). "Filter variasi kualitas" berbentuk sama dengan kotak cari utama, ikon lup dekoratif di kiri (bukan tombol; ketukan memfokuskan kotak) (D-023).

### Dokumen S (D-054, D-055, D-057)

Dimuat saat pertama dibuka: pemilih tahun/triwulan, daftar RT dengan ringkasan error/peringatan, tambah RT dengan cek duplikat numerik, tabel ART tersimpan otomatis (13 kolom angka, hapus baris dua ketukan), panel temuan (error di atas; warning dengan "Sudah dicek"), rekap RT (termasuk catatan `?`), status penyimpanan (utama/cadangan/gagal), dan pemulihan gagal simpan (unduh JSON, salin teks, simpan ulang, `beforeunload`).

### Scan Dokumen (D-032, D-033)

- Dialog layar penuh dari ikon kamera. Alur: foto, crop, pratinjau, kirim, periksa.
- Peringatan privasi (`Alert` warning) selalu tampil di bawah "Ambil foto" dan "Pilih dari galeri": "Foto akan dikirim ke Model AI. Pastikan nama dan alamat responden tidak ikut. Lakukan cropping bila perlu."
- Menunggu Gemini: `Skeleton`, bukan teks tunggu polos.
- Hasil berupa tabel dengan tombol (+) di kiri. Di bawah 768 px, Jenis/Kualitas digabung dan LK/S digabung; label `LK` dan `S` tetap terlihat.
- Status baris selalu teks: "Mencocokkan…", "Pilih kode", "Perlu dicek".
- Kode terisi otomatis hanya bila tepat satu calon cocok persis. Pilih kode lewat sheet bawah (semua calon; kotak cari bila > 5; hanya daftar yang menggulir; "Pilih manual" memakai ulang Cari Kode).
- Tombol `row-kode`: terisi = success; tanpa kode "Pilih kode" = primary; sedang mencocokkan = netral.

## Elevation, Depth, Shapes

Datar; pemisahan lewat permukaan dan garis tipis. Elevasi hanya untuk sheet, dialog, dan toast. Radius dari style terpasang (`base-nova`); tanpa override kecuali item menu navigasi (D-047). Baris daftar tanpa kotak.

## Do's and Don'ts

- Tampilkan progres unduhan DB dan coba ulang saat gagal (D-019).
- Jangan membuat rentang halaman terlihat seperti halaman pasti.
- Teks dari jaringan (nomor versi) dirender sebagai teks, bukan HTML.
- Ikon kamera tidak aktif memakai `aria-disabled="true"`, bukan `disabled` (D-022).
- Jangan memakai ulang ilustrasi atau merek Sibaku.
