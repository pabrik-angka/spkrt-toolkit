---
name: SPKRT Toolkit
description: Alat cari kode komoditas untuk petugas lapangan; terang, tenang, berfokus pada kode dan halaman.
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

1. Tetapkan brief layar dengan `/impeccable shape` (layar Cari Kode lebih dulu).
2. Planner memasukkan keputusan yang mengubah D-016 ke `decisions.md` dan handoff T-009.
3. Coder membangun UI di T-009 mengikuti dokumen ini dan skill `daisyui`.
4. Setelah halaman berjalan: `/impeccable critique`, lalu `/impeccable audit` (kontras, responsif, a11y), lalu `/impeccable polish`.
5. Re-run `/impeccable document` agar dokumen ini berganti dari seed ke token nyata.

## Colors

Strategi: tema DaisyUI `corporate` apa adanya (terang, biru, datar), dikunci lewat `data-theme="corporate"` di `<html>` dan `<meta name="color-scheme" content="light">`. Nilai persis warna mengikuti definisi tema; dokumen ini hanya menetapkan peran.

- **`primary` (biru corporate):** kode komoditas, tautan, chip aktif, tombol utama.
- **`base-100/200/300` dan `base-content`:** latar, permukaan baris, garis tipis, teks.
- **Status halaman:** `success` (Pasti), `warning` (Rentang Kelas), `ghost`/netral (Rentang Kategori dan Tidak tercetak), sesuai pemetaan D-016.
- **Kontras:** teks berukuran kecil, termasuk kode komoditas, minimal 4,5:1 terhadap latarnya. Bila `primary` pada `base-100` kurang, pakai turunan lebih gelap dari `primary` (The Token Rule), jangan hue baru. Ukur dengan alat kontras sebelum dianggap lulus.
- **Pemuatan tema:** salin blok variabel `corporate` ke `css/app.css` (tanpa `themes.css` penuh dan tanpa tema lain), sehingga mudah di-cache `sw.js`. Keputusan implementasi akhir ada pada Planner.

**The Label Rule.** Status halaman tidak pernah hanya berupa warna; teks badge selalu ada.

**The Single Theme Rule.** Tidak ada `prefers-color-scheme: dark`, tidak ada `theme-controller`, dan tema `dark` tidak dimuat.

## Typography

Dua peran: sans netral yang terbaca untuk teks (system font stack, tanpa unduhan font), dan monospace untuk kode komoditas, nomor halaman, dan input cari. Huruf kode kelompok (A, B, C, ...) di daftar jelajah ditampilkan besar dan ringan seperti Sibaku. Font tambahan hanya boleh bila ikut di-cache `sw.js` agar tetap tampil offline. Skala ukuran dan bobot `[to be resolved during implementation]`.

**The Code-First Rule.** Kode komoditas selalu tampil lebih menonjol dan berwarna `primary` dibanding namanya.

## Layout

Satu kolom, mobile-first. Kotak cari menempel di atas dan selalu terlihat. Hierarki dan hasil cari berupa daftar polos tanpa kartu (kesepakatan menunggu keputusan Planner atas kata "kartu" di D-016). Detail komoditas dan variasi kualitas memakai sheet dari bawah dengan pegangan tarik. Target sentuh minimal 44 px. Hasil cari menebalkan kata yang cocok.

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
- Verifikasi tampilan di ponsel bermode gelap, lalu pastikan tetap terang.

**Don't**

- Jangan menambah mode gelap, `theme-controller`, atau tema otomatis mengikuti perangkat.
- Jangan menambah warna di luar token tema (The Token Rule).
- Jangan override radius atau mengganti komponen DaisyUI dengan komponen buatan sendiri tanpa alasan tertulis.
- Jangan memakai ulang ilustrasi atau merek Sibaku.
- Jangan membuat rentang halaman terlihat seperti halaman pasti.
- Jangan menjalankan `/impeccable live` sebelum CSP dan skrip pendukungnya disetujui user.
