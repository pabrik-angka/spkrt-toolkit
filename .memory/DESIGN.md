---
name: SPKRT Toolkit
description: Alat cari dan scan kode komoditas untuk petugas lapangan; mode terang dan gelap mengikuti perangkat atau pilihan petugas, berfokus pada kode dan halaman.
---

<!-- Ditetapkan bersama ui-ux-pro-max (D-074): theme Sky + Montserrat heading. Gunakan impeccable (document/extract/layout/critique/audit/polish) setelah ada kode untuk merekam, menormalkan, dan mengaudit token serta komponen nyata. -->

## Overview

**Creative North Star: "Daftar rujukan yang rapi di tangan petugas."** Alat kerja (mode Operate, gaya **Minimalism & Swiss Style**), bukan etalase. Arah visual merujuk Sibaku: daftar polos tanpa kartu, kode menonjol berfont monospace, kata yang cocok ditebalkan. Pembedanya: status halaman selalu terlihat.

Berlaku untuk branch `migrasi-vite` (`D-059`, `D-069`, `D-073`, `D-074`); `main` masih memakai versi DaisyUI dokumen ini.

**Komponen:** `shadcn/ui` sebagai komponen dasar (`base-nova`, Base UI). Registry pelengkap (ReUI, KokonutUI, Magic UI, dll.) hanya menggantikan komponen dasar untuk kasus tertentu atas keputusan user dan review agent (`D-073`). Aturan kerja dan urutan acuan ada di `.rules/ui.md`.

- Satu aksen (`primary`) untuk kode, tautan, dan chip; warna status dipisah dari aksen.
- Tanpa ilustrasi hero atau dekorasi.

## Colors

Token semantik `shadcn/ui` di `src/styles/index.css` memakai **Theme Sky** (`D-074`): mode terang (`:root`) dan gelap (`.dark`). Tidak ada tema bernama. Bawaan mengikuti `prefers-color-scheme`; petugas dapat menggantinya lewat tombol matahari/bulan di header, pilihan tersimpan di `localStorage` (`spkrt-theme`). Nilai simpanan lama `sunset` dibaca gelap, `corporate` dibaca terang. `<meta name="color-scheme">` dan `<meta name="theme-color">` mengikuti mode aktif.

- **`primary` (Sky, teruji `>= 4,5:1`):** kode komoditas, tautan, chip aktif, tombol utama. Mode terang (`:root`) memakai `sky-700` (`oklch(0.500 0.134 242.7)`, kontras `5.85:1` di atas putih dan untuk `--primary-foreground` putih — `sky-500`/`sky-600` tidak dipakai sebagai warna teks/tombol utama karena di bawah `4,5:1`). Mode gelap (`.dark`) memakai `sky-400` (`oklch(0.746 0.160 232.7)`, kontras `9.06:1` di atas `--background` / `8.19:1` di atas `--card`, `--primary-foreground` gelap `oklch(0.145 0.02 240)`).
- **`background`, `card`, `muted`, `border`, `foreground`, `muted-foreground`:** latar terang putih bersih (`oklch(1 0 0)`) agar terbaca di bawah sinar matahari; `--muted` `oklch(0.968 0.005 245)` dengan `--muted-foreground` `oklch(0.45 0.01 250)` (`6.78:1`). Mode gelap: `--background` `oklch(0.145 0.015 240)`, `--card` `oklch(0.205 0.015 240)`, `--muted-foreground` `oklch(0.74 0.015 250)`.
- **Status halaman (D-016) & tipe hasil cari (D-051):** Pasti / `Kualitas` = `success` (`oklch(0.46 0.14 155)` light / `oklch(0.75 0.15 155)` dark); Rentang Kelas / `Komoditas` = `warning` amber terkalibrasi (`oklch(0.48 0.14 70)` light / `oklch(0.82 0.15 80)` dark); error/hapus = `destructive` (`oklch(0.52 0.21 25)` light / `oklch(0.74 0.17 25)` dark); Rentang Kategori dan Tidak tercetak = netral. Label tipe hasil cari selalu disertai teks.
- **Kontras:** semua teks kecil, termasuk kode dan `muted-foreground`, `>= 4,5:1` di kedua mode (foreground status di `.dark` harus kontras tinggi, tidak memakai skala `-600` yang gelap). Penyesuaian nilai dilakukan di token `src/styles/index.css`, bukan warna lepas di komponen.
- **Pengecualian token (D-022, D-023, D-046):** `camera.png`, `search.png`, `mic.png` di `assets/icons/`. Ikon UI PNG lain butuh keputusan baru. Ikon aplikasi PWA (D-027) di luar aturan ini.

**The Token Rule.** Warna selalu lewat token; tanpa hex lepas atau hue baru di komponen.

**The Label Rule.** Status tidak pernah hanya warna; teks selalu ada.

**The Dual Mode Rule.** Tepat dua mode (terang, gelap).

## Typography

- **Heading (`--font-heading`):** **Montserrat** (weight `600`–`700`, **lokal/ter-bundel agar ikut ter-precache Service Worker**, tanpa request CDN eksternal) khusus judul aplikasi, `SheetTitle`/`DialogTitle`, dan heading bagian (`D-074`).
- **Body (`--font-sans`):** sans sistem (`system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`) agar tetap ringan dan tidak melebar di layar 390 px.
- **Kode & angka (`--font-mono`):** monospace dengan `tabular-nums` untuk kode komoditas, nomor halaman, dan input cari. Huruf kode kelompok di daftar jelajah besar dan ringan. Ukuran mengikuti `.rules/ui.md`.

**The Code-First Rule.** Kode komoditas selalu lebih menonjol daripada namanya dan berwarna `primary`.

## Layout

Satu kolom, mobile-first. Target sentuh `>= 44 px` (diubah sekali di file komponen `src/components/ui/`) dengan jarak antar-kontrol sentuh minimal `8 px` (`gap-2`).

### Header dan navigasi (D-043, D-047, D-048, D-050)

- Header: tombol menu di kiri, judul "SPKRT Toolkit", badge Offline (`role="status" aria-atomic="true"`, `whitespace-nowrap`) saat offline, tombol bulat cek database (`update-button`), dan pengalih mode (`gap-2` antar-tombol).
- Navigasi: panel samping kiri (`shadcn/ui` `Sheet`). Atas: blok merek (ikon 32 px + nama) dengan pemisah. Menu tanpa padding dan tanpa radius: "Pencarian Kode" (bawaan, ikon lup), lalu kelompok collapse bawaan terbuka "Lembar Bantu" berisi "Dokumen LK" dan "Dokumen S" (menjorok, tanpa ikon). Membuka collapse tidak menutup panel samping. Teks item rata tengah vertikal. Panel isi disembunyikan tanpa dibongkar sehingga kueri bertahan.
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

Kotak bentrok versi RT (`s-conflict`, D-058, D-078) tampil di atas daftar RT bila versi utama dan salinan cadangan berbeda, dengan pilihan versi dan unduh cadangan; kegagalan menyimpan pilihan tampil sebagai `Alert` (`s-conflict-error`). Selama pilihan diproses (sejak ketukan kedua sampai daftar dimuat ulang), edit rincian RT itu nonaktif (sel, tambah dan hapus ART, "Sudah dicek"); RT lain tetap bisa diedit, dan kunci dilepas juga bila penyimpanan gagal.

Sesudah IndexedDB pulih di sesi yang sama (D-079), simpan tidak menimpa versi utama yang berbeda dengan salinan sesi yang belum ditampilkan: isinya tetap ditulis ke salinan (status cadangan). Lalu, bila tidak ada edit tertunda, RT itu dikunci sebentar, daftar dimuat ulang ke versi utama, dan kotak bentrok tampil tanpa muat ulang halaman. Edit sesudahnya ditulis ke IndexedDB dan salinan dipertahankan sampai petugas memilih.

Scan Blok IV.1 (D-054): di rincian RT, tombol "Foto tabel ART" dan "Dari galeri" (input berkas `hidden`, target sentuh pada tombol), peringatan privasi selalu tampil, crop memakai `Cropper`, `Skeleton` saat membaca, galat di tempat dengan "Kirim ulang". Draf ditandai banner `Alert` warning dengan "Simpan hasil scan"; `Dialog` konfirmasi memuat jumlah baris, sel belum terbaca, error, dan warning. "Sudah dicek" nonaktif selama draf. Pindah RT atau periode memunculkan `Dialog` buang draf. Scan dan simpan draf nonaktif untuk RT terkunci, bentrok, atau belum tersimpan.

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
