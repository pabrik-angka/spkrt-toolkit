---
name: SPKRT Toolkit
description: Alat cari dan scan kode komoditas untuk petugas lapangan; terang, tenang, berfokus pada kode dan halaman.
---

<!-- SEED: established with the user before implementation; re-run /impeccable document once there's code to capture the actual tokens and components. -->

## Overview

**Creative North Star: "Daftar rujukan yang rapi di tangan petugas."** Aplikasi ini alat kerja (mode Operate), bukan etalase. Arah visual diambil dari Sibaku: daftar polos tanpa kartu, kode tampil menonjol dan berfont monospace, dan kata yang cocok ditebalkan di hasil cari. Perbedaannya: hanya mode terang, warna dan komponen mengikuti DaisyUI tema `corporate`, dan ada pembeda status halaman yang tidak dimiliki Sibaku.

**Key Characteristics:**

- Hanya mode terang. Tidak ada mode gelap dan tidak ada pengalih tema.
- Tema DaisyUI 5 `corporate` dikunci sebagai satu-satunya tema. Komponen mengikuti DaisyUI.
- Satu aksen (`primary`) untuk kode, tautan, dan chip; warna status dipisah dari aksen.
- Ilustrasi hero dan dekorasi belum diputuskan; bawaan aman: tidak ada.

**Pembagian wewenang (berlaku untuk semua pekerjaan UI):**

| Hal | Pemilik |
| --- | --- |
| Komponen, nama kelas, warna semantik, radius, tema | DaisyUI (`.agents/skills/daisyui/`) |
| Tata letak, tipografi, jarak, hierarki, status kosong/gagal/memuat, gerak, UX | impeccable, mengikuti dokumen ini |
| Isi, istilah, kebutuhan pengguna | `PRODUCT.md` |

**The Token Rule.** Warna selalu lewat token tema DaisyUI (`primary`, `success`, `warning`, `base-*`, `neutral`). Impeccable tidak menambah palet, hex lepas, atau hue baru. Bila perlu variasi, turunkan dari token yang ada (mis. lebih gelap), jangan buat warna baru.

**The Ownership Rule.** Bila impeccable dan DaisyUI berbeda pendapat soal komponen atau warna, DaisyUI menang. Bila berbeda soal tata letak, tipografi, atau UX, dokumen ini menang. Bila dokumen ini bertentangan dengan keputusan di `decisions.md`, keputusan itu menang dan dokumen ini diperbarui.

**Alur kerja desain:**

1. Tetapkan brief atau spesifikasi layar (`/impeccable shape` atau spec di `docs/superpowers/specs/`).
2. Planner memasukkan keputusan ke `decisions.md` dan handoff task terkait.
3. Coder membangun UI sesuai handoff, mengikuti dokumen ini dan skill `daisyui`.
4. Setelah halaman berjalan: `/impeccable critique`, lalu `/impeccable audit` (kontras, responsif, a11y), lalu `/impeccable polish`.
5. Re-run `/impeccable document` agar dokumen ini berganti dari seed ke token nyata.

## Colors

Strategi: tema DaisyUI `corporate` apa adanya (terang, biru, datar), dikunci lewat `data-theme="corporate"` di `<html>` dan `<meta name="color-scheme" content="light">`. Nilai persis warna mengikuti definisi tema; dokumen ini hanya menetapkan peran.

- **`primary` (biru corporate):** kode komoditas, tautan, chip aktif, tombol utama.
- **`base-100/200/300` dan `base-content`:** latar, permukaan baris, garis tipis, teks.
- **Status halaman:** `success` (Pasti), `warning` (Rentang Kelas), `ghost`/netral (Rentang Kategori dan Tidak tercetak), sesuai pemetaan D-016.
- **Kontras:** teks berukuran kecil, termasuk kode komoditas, minimal 4,5:1 terhadap latarnya. Bila `primary` pada `base-100` kurang, pakai turunan lebih gelap dari `primary` (The Token Rule), jangan hue baru. Ukur dengan alat kontras sebelum dianggap lulus.
- **Dua pengecualian token (D-022, D-023):** ikon `assets/icons/camera.png` (berwarna, pilihan user) dan `assets/icons/search.png` (hitam murni netral, pilihan user) adalah gambar PNG dengan warnanya sendiri. Di dalam UI, hanya keduanya yang mengecualikan The Token Rule; semua warna UI lain tetap token tema, dan ikon UI PNG lain butuh keputusan baru. Ikon aplikasi PWA (D-027) di luar aturan ini.
- **Pemuatan tema:** salin blok variabel `corporate` ke `css/app.css` (tanpa `themes.css` penuh dan tanpa tema lain), sehingga mudah di-cache `sw.js`. Keputusan implementasi akhir ada pada Planner.

**The Label Rule.** Status halaman tidak pernah hanya berupa warna; teks badge selalu ada.

**The Single Theme Rule.** Tidak ada `prefers-color-scheme: dark`, tidak ada `theme-controller`, dan tema `dark` tidak dimuat.

## Typography

Dua peran: sans netral yang terbaca untuk teks (system font stack, tanpa unduhan font), dan monospace untuk kode komoditas, nomor halaman, dan input cari. Huruf kode kelompok (A, B, C, ...) di daftar jelajah ditampilkan besar dan ringan seperti Sibaku. Font tambahan hanya boleh bila ikut di-cache `sw.js` agar tetap tampil offline. Skala ukuran dan bobot `[to be resolved during implementation]`.

**The Code-First Rule.** Kode komoditas selalu tampil lebih menonjol dan berwarna `primary` dibanding namanya.

## Layout

Satu kolom, mobile-first. Kotak cari menempel di atas dan selalu terlihat. Ikon kamera berada di dalam kotak cari, di sisi kanan, satu baris dengan input; tidak ada tombol terpisah (D-022). Perilakunya bergantung pada pengait `onScan` (D-033 butir 3f): bila diberikan, ikon aktif berlabel "Scan Dokumen" dan membuka layar scan (penyambungan di aplikasi dikerjakan di T-018); tanpa `onScan`, ikon hanya memunculkan keterangan "Scan Kamera segera hadir" sesaat di bawah bilah cari tanpa menggeser daftar. Input diberi ruang di kanan agar tombol "x" bawaan peramban berada di kiri ikon. Hierarki dan hasil cari berupa daftar polos tanpa kartu (D-020 butir 4). Detail komoditas dan variasi kualitas memakai `modal` dengan `modal-bottom` di ponsel; pegangan hanya visual, tanpa gestur tarik (D-020 butir 5). Kotak "Filter variasi kualitas" di sheet itu berbentuk sama dengan kotak cari utama (tinggi 44 px, font monospace) dengan ikon lup dekoratif 24 px di sisi kiri; ikon bukan kontrol, sentuhan padanya memfokuskan kotak, dan sisi kanan dibiarkan untuk tombol "x" bawaan peramban (D-023). Target sentuh minimal 44 px, termasuk ikon kamera (gambar 24 px, area sentuh 44 x 44 px). Hasil cari menebalkan kata yang cocok.

### Layar Scan Dokumen (D-032, D-033; T-018)

- `<dialog>` layar penuh dari ikon kamera, bukan tab. Alur: foto, crop, pratinjau, kirim, periksa hasil.
- Peringatan privasi selalu tampil di bawah tombol "Ambil foto" dan "Pilih dari galeri", teks rata tengah: "Foto akan dikirim ke Model AI. Pastikan nama dan alamat responden tidak ikut. Lakukan cropping bila perlu."
- Hasil berupa tabel dengan tombol (+) di kolom kiri. Di bawah 768 px, Jenis/Kualitas digabung dan LK/S digabung; label `LK` dan `S` tetap terlihat.
- Status baris selalu berupa teks: "Mencocokkan…", "Pilih kode", "Perlu dicek". Ikon atau warna saja tidak cukup.
- Kode terisi otomatis hanya bila tepat satu calon cocok persis. Memilih kode lewat sheet bawah (maksimal 5 calon dan "Pilih manual"); "Pilih manual" memakai ulang layar Cari Kode.
- Warna tombol (token digelapkan agar teks putih minimal 4,5:1): `success` 85% sekitar 4,9:1, `primary` 90% sekitar 5,3:1. `cand-manual` ("Pilih manual") memakai biru.

| Keadaan `row-kode` | Kelas tambahan |
| --- | --- |
| kode terisi (otomatis atau dipilih) | `btn-success [--btn-color:color-mix(in_oklab,var(--color-success)_85%,black)]` |
| tanpa kode, sedang mencocokkan | tidak ada (netral) |
| tanpa kode, "Pilih kode" | `btn-primary [--btn-color:color-mix(in_oklab,var(--color-primary)_90%,black)]` |

## Elevation & Depth

Datar. Pemisahan lewat perbedaan permukaan dan garis tipis, bukan bayangan. Satu-satunya elevasi nyata: sheet dan toast.

## Shapes

Radius mengikuti tema `corporate` (sudut kecil); tidak ada override radius. Kotak cari memakai radius field tema, bukan bentuk pil seperti Sibaku. Chip dan badge bersudut kecil. Baris daftar tanpa kotak.

## Do's and Don'ts

**Do**

- Pertahankan satu tema terang (`corporate`) untuk semua petugas.
- Pakai komponen DaisyUI (`input`, `btn`, `badge`, `modal`, `progress`, `toast`) dan baca skill `daisyui` sebelum menulis kelas.
- Tampilkan progres unduhan DB dan jalan coba ulang saat gagal (D-019).
- Tampilkan "Cocok di kualitas: ..." pada komoditas induk.
- Letakkan ikon kamera di dalam kotak cari; dengan `onScan` ikon membuka Scan Dokumen, tanpa `onScan` hanya memunculkan "segera hadir" saat disentuh (D-022, D-033).
- Beri kotak "Filter variasi kualitas" bentuk yang sama dengan kotak cari utama, dengan ikon lup dekoratif di kiri (D-023).
- Verifikasi tampilan di ponsel bermode gelap, lalu pastikan tetap terang.

**Don't**

- Jangan menambah mode gelap, `theme-controller`, atau tema otomatis mengikuti perangkat.
- Jangan menambah warna di luar token tema (The Token Rule).
- Jangan override radius atau mengganti komponen DaisyUI dengan komponen buatan sendiri tanpa alasan tertulis.
- Jangan memakai ulang ilustrasi atau merek Sibaku.
- Jangan membuat rentang halaman terlihat seperti halaman pasti.
- Jangan memakai atribut `disabled` untuk ikon kamera (DaisyUI menurunkan opasitasnya); saat tidak aktif pakai `aria-disabled="true"` (D-022).
- Jangan menjadikan ikon lup di kotak filter sebagai tombol atau tab stop, dan jangan menambah ikon UI PNG ketiga tanpa keputusan baru (D-023).
- Jangan menjalankan `/impeccable live` sebelum CSP dan skrip pendukungnya disetujui user.
