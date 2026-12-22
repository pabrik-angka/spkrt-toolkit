---
name: SPKRT Toolkit
description: Alat cari dan scan kode komoditas untuk petugas lapangan; mendukung tema terang dan gelap yang mengikuti perangkat atau pilihan petugas, berfokus pada kode dan halaman.
---

<!-- SEED: established with the user before implementation; re-run /impeccable document once there's code to capture the actual tokens and components. -->

## Migrasi (D-059)

Di branch `migrasi-vite`, komponen dan kelas DaisyUI diganti padanan ReUI/shadcn. Yang tetap berlaku: dua tema (nilai `corporate`/`sunset`), The Token Rule, The Label Rule, The Code-First Rule, layout, teks, target sentuh 44 px, dan kontras 4,5:1. Ownership Rule kini memihak ReUI/shadcn untuk komponen dan warna.

## Overview

**Creative North Star: "Daftar rujukan yang rapi di tangan petugas."** Aplikasi ini alat kerja (mode Operate), bukan etalase. Arah visual diambil dari Sibaku: daftar polos tanpa kartu, kode tampil menonjol dan berfont monospace, dan kata yang cocok ditebalkan di hasil cari. Perbedaannya: warna dan komponen mengikuti DaisyUI 5 (`corporate` untuk mode terang dan `sunset` untuk mode gelap, dapat dialihkan lewat Theme Controller), dan ada pembeda status halaman yang tidak dimiliki Sibaku.

**Key Characteristics:**

- Mendukung mode terang (`corporate`) dan mode gelap (`sunset`) melalui Theme Controller di header; bawaan mengikuti setelan perangkat pengguna (`prefers-color-scheme`).
- Komponen dan warna semantik mengikuti DaisyUI 5 (`themes.css`).
- Satu aksen (`primary`) untuk kode, tautan, dan chip; warna status dipisah dari aksen.
- Ilustrasi hero dan dekorasi belum diputuskan; bawaan aman: tidak ada.

**Pembagian wewenang (berlaku untuk semua pekerjaan UI):**

| Hal | Pemilik |
| --- | --- |
| Komponen, nama kelas, warna semantik, radius, tema | DaisyUI (`.agents/skills/daisyui/`) |
| Tata letak, tipografi, jarak, hierarki, status kosong/gagal/memuat, gerak, UX | impeccable, mengikuti dokumen ini |
| Isi, istilah, kebutuhan pengguna | `PRODUCT.md` |

**The Token Rule.** Warna selalu lewat token tema DaisyUI (`primary`, `success`, `warning`, `base-*`, `neutral`). Impeccable tidak menambah palet, hex lepas, atau hue baru. Bila perlu variasi, turunkan dari token yang ada (mis. lebih gelap), jangan buat warna baru.

**The Ownership Rule.** Bila impeccable dan DaisyUI berbeda pendapat soal komponen atau warna, DaisyUI menang. Bila berbeda soal tata letak, tipografi, atau UX, dokumen ini menang. Bila dokumen ini bertentangan dengan keputusan `D-` (`node tools/memory.mjs get <ID>`), keputusan itu menang dan dokumen ini diperbarui.

**Alur kerja desain:**

1. Tetapkan brief atau spesifikasi layar (`/impeccable shape` atau spec di `docs/superpowers/specs/`).
2. Planner mencatat keputusan dengan `add decision` (`tools/memory.mjs`) dan handoff task terkait.
3. Coder membangun UI sesuai handoff, mengikuti dokumen ini dan skill `daisyui`.
4. Setelah halaman berjalan: `/impeccable critique`, lalu `/impeccable audit` (kontras, responsif, a11y), lalu `/impeccable polish`.
5. Re-run `/impeccable document` agar dokumen ini berganti dari seed ke token nyata.

## Colors

Strategi: dua tema DaisyUI 5 — `corporate` (terang, biru, datar) dan `sunset` (gelap) — dengan default mengikuti preferensi perangkat (`prefers-color-scheme`) dan dapat diganti petugas lewat komponen `theme-controller` (`swap-rotate` ikon matahari/bulan) di header; pilihan tersimpan di `localStorage`. `<meta name="color-scheme">` dan `<meta name="theme-color">` diperbarui dinamis mengikuti tema aktif.

- **`primary`:** kode komoditas, tautan, chip aktif, tombol utama.
- **`base-100/200/300` dan `base-content`:** latar, permukaan baris, garis tipis, teks.
- **Status halaman:** `success` (Pasti), `warning` (Rentang Kelas), `ghost`/netral (Rentang Kategori dan Tidak tercetak), sesuai pemetaan D-016.
- **Label tipe hasil cari (D-051):** `badge-success` berteks `Kualitas` dan `badge-warning` berteks `Komoditas` pada baris kode hasil cari (bukan status halaman; teks label selalu ada); pada tema `corporate`, label `Kualitas` digelapkan 85% (`color-mix(in oklab, var(--color-success) 85%, black)`) agar kontras >= 4,5:1.
- **Kontras:** teks berukuran kecil, termasuk kode komoditas, minimal 4,5:1 terhadap latarnya di KEDUA tema (`corporate` dan `sunset`). Penggelapan turunan `primary`/`success` (`color-mix(... black)`) hanya diterapkan pada `[data-theme=corporate]` di `css/app.css` agar mode gelap `sunset` tetap mempertahankan kontras token bawaannya. Ukur dengan alat kontras sebelum dianggap lulus.
- **Tiga pengecualian token (D-022, D-023, D-046):** ikon `assets/icons/camera.png` (berwarna, pilihan user), `assets/icons/search.png` (hitam murni netral, pilihan user), dan `assets/icons/mic.png` (pilihan user sebagai aman di kedua tema) adalah gambar PNG dengan warnanya sendiri. Di dalam UI, hanya ketiganya yang mengecualikan The Token Rule; semua warna UI lain tetap token tema, dan ikon UI PNG lain butuh keputusan baru. Ikon aplikasi PWA (D-027) di luar aturan ini.
- **Pemuatan tema:** memuat `https://cdn.jsdelivr.net/npm/daisyui@5/themes.css` (di-precache oleh `sw.js` agar berjalan offline), ditambah blok `[data-theme=corporate]` dan aturan kontras bertema di `css/app.css`.

**The Label Rule.** Status halaman tidak pernah hanya berupa warna; teks badge selalu ada.

**The Dual Theme Rule (D-041).** Mendukung tepat dua tema (`corporate` terang dan `sunset` gelap) lewat `theme-controller` dengan bawaan mengikuti `prefers-color-scheme`; tidak menambah tema ketiga atau warna lepas di luar token tema.

## Typography

Dua peran: sans netral yang terbaca untuk teks (system font stack, tanpa unduhan font), dan monospace untuk kode komoditas, nomor halaman, dan input cari. Huruf kode kelompok (A, B, C, ...) di daftar jelajah ditampilkan besar dan ringan seperti Sibaku. Font tambahan hanya boleh bila ikut di-cache `sw.js` agar tetap tampil offline. Skala ukuran dan bobot `[to be resolved during implementation]`.

**The Code-First Rule.** Kode komoditas selalu tampil lebih menonjol dan berwarna `primary` dibanding namanya.

## Layout

Satu kolom, mobile-first. Header memuat tombol menu (burger) di kiri, judul "SPKRT Toolkit", badge Offline (saat offline), tombol bulat cek database, dan pengalih tema (D-043). Navigasi memakai komponen `drawer` DaisyUI di sisi kiri (menggantikan tab): bagian atas berisi blok merek (`drawer-brand`: ikon aplikasi 32 px + "SPKRT Toolkit") dengan garis pemisah di bawahnya, diikuti `menu` DaisyUI tanpa padding dan tanpa radius sudut (`p-0`, item `rounded-none`, target sentuh >= 44 px): item "Pencarian Kode" (bawaan, ikon lup; teks tiap item menu, termasuk "Lembar Bantu", "Dokumen LK", dan "Dokumen S", rata tengah vertikal dalam tinggi >= 44 px tanpa menyusutkan tinggi, D-050), serta kelompok collapse bawaan terbuka (`<details open><summary data-role="nav-lembar">`) "Lembar Bantu" (ikon dokumen; menyentuhnya membuka/menutup submenu tanpa menutup drawer atau mengganti panel) berisi "Dokumen LK" dan "Dokumen S" yang menjorok tanpa ikon (panel disembunyikan tanpa dibongkar sehingga kueri bertahan), dengan kaki drawer di bagian bawah (`mt-auto`, `data-role="drawer-footer"`) (D-047, D-048). Kaki drawer memuat, berurutan dari atas ke bawah dan semuanya rata tengah horizontal (`items-center text-center`): label "Versi {latest} tersedia" (`update-label`), tombol "Update aplikasi" (`app-update-button`, `btn btn-primary`, ikon unduh SVG, tinggi >= 44 px, lebar penuh), kutipan "خَيْرُ النَّاسِ أَنْفَعُهُمْ لِلنَّاسِ" (`drawer-quote`, `lang="ar"` dan `dir="rtl"`, `text-base`, teks statis yang selalu tampil), dan teks "SPKRT Toolkit {versi}" (`app-version`; tanpa nomor bila versi terpasang belum diketahui); label dan tombol `hidden` selama tidak ada versi baru (D-045). Versi terbaru dibaca dari rilis terbaru GitHub dan dicek paling sering sekali per jam saat online; cek yang gagal, atau repo tanpa rilis, tidak menampilkan label dan tidak menimbulkan galat. Nomor versi hanyalah label rilis, bukan jaminan isi identik dengan situs saat itu (D-045 butir 4 dan 5). Tombol "Update aplikasi" memakai nama hook `app-update-button`; `update-button` tetap tombol cek database di header. Hasil cek database tampil sebagai `toast toast-top toast-center` (satu toast pada satu waktu, hilang otomatis dalam 2000 ms) memakai `alert-success`/`alert-warning`/`alert-error` (pada `corporate`, `alert-success` digelapkan 85% agar kontras >= 4,5:1). Kotak cari menempel di atas dan selalu terlihat. Pada layar Cari Kode utama, ikon kamera berada di dalam kotak cari, di sisi kanan, satu baris dengan input; tidak ada tombol terpisah (D-022). Perilakunya bergantung pada pengait `onScan` dan `onPick` (D-033 butir 3f, D-042): bila `onPick` diberikan (mode `"Pilih manual"` dari Scan Dokumen), ikon kamera dan keterangannya dihilangkan, ikon mikrofon (`mic-button`) tetap dipasang di ujung kanan kotak cari (`end-0`), dan input memakai `pe-11` agar tombol "x" bawaan peramban berada di kiri mikrofon (D-052); selain itu, bila `onScan` diberikan, ikon aktif berlabel "Scan Dokumen" dan membuka layar scan (T-018), dan tanpa `onScan`, ikon hanya memunculkan keterangan "Scan Kamera segera hadir" sesaat di bawah bilah cari tanpa menggeser daftar. Pada layar Cari Kode utama tanpa `onPick`, ikon mikrofon (`mic-button`, 44 x 44 px, ikon 24 px, `aria-label="Cari dengan suara"`) berada tepat di kiri ikon kamera di dalam kotak cari, dan input memakai ruang kanan (`pe-24`) agar tombol "x" bawaan peramban berada di kiri keduanya (D-046). Pencarian suara memakai Web Speech API (`lang = "id-ID"`) khusus saat online: pemakaian pertama menampilkan dialog info `alert alert-info` (digelapkan pada `corporate` agar kontras >= 4,5:1) dengan tombol "Mulai bicara" (disimpan di `spkrt-voice-info`) dan "Batal", sedangkan pemakaian berikutnya langsung membuka dialog rekam (sheet bawah setinggi 240 px: "Mendengarkan…" di atas rata kiri, teks sementara `aria-live="polite"` di bawah judul (satu baris saja, dipotong dengan elipsis bila lebih panjang agar tidak menimpa aura; teks lengkap tetap ada di DOM dan hasil final masuk utuh ke kotak cari), ikon `mic.png` rata tengah di dalam lingkaran beraura DaisyUI (`aura`, token tema saja: `text-primary`, `bg-base-200`, `bg-base-100`; D-052), dan tombol "Batal" di bawah rata kanan); hasil final mengisi kotak cari, menutup dialog, dan langsung mencari, sementara menutup dialog atau melepas halaman memanggil `abort()`. Input diberi ruang di kanan (hanya saat ikon tampil) agar tombol "x" bawaan peramban berada di kiri ikon. Hierarki dan hasil cari berupa daftar polos tanpa kartu (D-020 butir 4). Detail komoditas dan variasi kualitas memakai `modal` dengan `modal-bottom` di ponsel; pegangan hanya visual, tanpa gestur tarik (D-020 butir 5). Kotak "Filter variasi kualitas" di sheet itu berbentuk sama dengan kotak cari utama (tinggi 44 px, font monospace) dengan ikon lup dekoratif 24 px di sisi kiri; ikon bukan kontrol, sentuhan padanya memfokuskan kotak, dan sisi kanan dibiarkan untuk tombol "x" bawaan peramban (D-023). Target sentuh minimal 44 px, termasuk tombol header, item menu drawer, dan ikon kamera saat ditampilkan (gambar 24 px, area sentuh 44 x 44 px). Hasil cari menebalkan kata yang cocok. Hasil cari menampilkan baris kandidat kualitas (`<kode 10 digit>` + label `Kualitas`, `<nama komoditas> | <nama kualitas>`, LK dan S) di atas baris komoditas (`<kode_kom>` + label `Komoditas`, `<nama komoditas>`, catatan `Cocok di kualitas: ...`, LK dan S), diurutkan dari yang paling mendekati kata kunci; ketukan baris kualitas maupun komoditas membuka modal variasi kualitas komoditas induknya, sedangkan pada mode pilih manual (`onPick`) baris kualitas mendapat tombol "Pilih" (`pick-hasil`, tinggi >= 44 px) di sampingnya untuk memilih langsung kode 10 digit tanpa membuka modal. Daftar komoditas KELAS di mode jelajah tetap polos tanpa label tipe (D-051). Layar **Dokumen S** (`panel-s`, dimuat malas saat `nav-s` pertama diklik) menyediakan pemilih tahun/triwulan, daftar RT per triwulan dengan ringkasan error/peringatan, penambahan RT dengan cek duplikat numerik, tabel ART tersimpan otomatis (13 kolom angka, hapus baris dua ketukan), panel temuan (`error` di atas, `warning` dengan tombol "Sudah dicek" tersimpan di RT), rekap keterangan RT (termasuk catatan belum pasti untuk `?`), indikator status penyimpanan (`utama`, `cadangan`, `gagal`), serta jalur pemulihan gagal simpan (unduh JSON RT, salin teks, simpan ulang, dan peringatan `beforeunload`) (D-054, D-055, D-057).

### Layar Scan Dokumen (D-032, D-033, D-041; T-018)

- `<dialog>` layar penuh dari ikon kamera, bukan tab. Alur: foto, crop, pratinjau, kirim, periksa hasil.
- Peringatan privasi selalu tampil di bawah tombol "Ambil foto" dan "Pilih dari galeri" memakai komponen DaisyUI `alert alert-warning` (`role="alert"`) dengan ikon peringatan SVG dan teks: "Foto akan dikirim ke Model AI. Pastikan nama dan alamat responden tidak ikut. Lakukan cropping bila perlu."
- Saat mengirim/menunggu jawaban Gemini, tampilkan komponen DaisyUI `skeleton` persegi panjang berisi konten (`w-full`) menggantikan teks tunggu polos.
- Hasil berupa tabel dengan tombol (+) di kolom kiri. Di bawah 768 px, Jenis/Kualitas digabung dan LK/S digabung; label `LK` dan `S` tetap terlihat.
- Status baris selalu berupa teks: "Mencocokkan…", "Pilih kode", "Perlu dicek". Ikon atau warna saja tidak cukup.
- Kode terisi otomatis hanya bila tepat satu calon cocok persis. Memilih kode lewat sheet bawah (semua calon tanpa batas jumlah, dengan kotak cari `cand-filter` di atas daftar bila calon > 5, hanya daftar yang menggulir, dan "Pilih manual"); "Pilih manual" memakai ulang layar Cari Kode.
- Warna tombol dan `cand-kode`: pada tema `corporate` token digelapkan via `css/app.css` (`success` 85%, `primary` 90%, `cand-kode` 85%) agar kontras >= 4,5:1; pada tema `sunset` memakai token bawaan tema dengan kontras >= 4,5:1. `cand-manual` ("Pilih manual") memakai `btn-primary` + kelas tema.

| Keadaan `row-kode` | Kelas |
| --- | --- |
| kode terisi (otomatis atau dipilih) | `btn-success btn-scan-success` |
| tanpa kode, sedang mencocokkan | tidak ada (netral) |
| tanpa kode, "Pilih kode" | `btn-primary btn-scan-primary` |

## Elevation & Depth

Datar. Pemisahan lewat perbedaan permukaan dan garis tipis, bukan bayangan. Satu-satunya elevasi nyata: sheet, drawer, dan toast.

## Shapes

Radius mengikuti tema `corporate` (sudut kecil); tidak ada override radius. Kotak cari memakai radius field tema, bukan bentuk pil seperti Sibaku. Chip dan badge bersudut kecil. Baris daftar tanpa kotak.

## Do's and Don'ts

**Do**

- Pertahankan dua tema resmi (`corporate` terang dan `sunset` gelap) lewat Theme Controller di header (tombol menu di kiri; tombol cek database bulat + pengalih tema di kanan judul), navigasi lewat `drawer` kiri, dan hasil cek database lewat `toast` atas-tengah (D-043).
- Pakai komponen DaisyUI (`input`, `btn`, `badge`, `modal`, `alert`, `skeleton`, `swap`, `theme-controller`, `progress`, `toast`, `drawer`, `menu`, `loading`) dan baca skill `daisyui` sebelum menulis kelas.
- Tampilkan progres unduhan DB dan jalan coba ulang saat gagal (D-019).
- Tampilkan label "Versi {latest} tersedia" dan tombol "Update aplikasi" di kaki drawer hanya saat versi rilis terbaru berbeda dari versi terpasang; cek versi yang gagal atau repo tanpa rilis berarti tanpa label dan tanpa galat, dan teks versi dipasang lewat `textContent` karena berasal dari jaringan (D-045).
- Tampilkan "Cocok di kualitas: ..." pada komoditas induk.
- Tampilkan kandidat kualitas (label `Kualitas`) di atas komoditas (label `Komoditas`) pada hasil cari dan tombol "Pilih" langsung pada baris kualitas di mode pilih manual (D-051).
- Letakkan ikon kamera di dalam kotak cari; dengan `onScan` ikon membuka Scan Dokumen, tanpa `onScan` hanya memunculkan "segera hadir" saat disentuh (D-022, D-033).
- Pasang ikon mikrofon (`mic-button`) pada kotak cari: di kiri ikon kamera (`end-11`) pada layar Cari Kode utama dan di ujung kanan (`end-0`, tanpa kamera) pada mode `onPick`; tampilkan dialog info `alert alert-info` hanya pada pemakaian pertama (`spkrt-voice-info`), beri dialog rekam satu ikon beraura DaisyUI (hanya satu aura per halaman), dan panggil `abort()` saat dialog rekam ditutup atau halaman dilepas (D-046, D-052).
- Beri kotak "Filter variasi kualitas" bentuk yang sama dengan kotak cari utama, dengan ikon lup dekoratif di kiri (D-023).
- Verifikasi kontras dan tampilan di kedua mode (`corporate` terang dan `sunset` gelap).

**Don't**

- Jangan menambah tema ketiga di luar `corporate` dan `sunset`.
- Jangan menambah warna di luar token tema (The Token Rule).
- Jangan override radius (kecuali item menu drawer yang ditetapkan tanpa radius oleh D-047) atau mengganti komponen DaisyUI dengan komponen buatan sendiri tanpa alasan tertulis.
- Jangan memakai ulang ilustrasi atau merek Sibaku.
- Jangan membuat rentang halaman terlihat seperti halaman pasti.
- Jangan memakai atribut `disabled` untuk ikon kamera (DaisyUI menurunkan opasitasnya); saat tidak aktif pakai `aria-disabled="true"` (D-022).
- Jangan menjadikan ikon lup di kotak filter sebagai tombol atau tab stop, dan jangan menambah ikon UI PNG ketiga tanpa keputusan baru (D-023).
- Jangan menjalankan `/impeccable live` sebelum CSP dan skrip pendukungnya disetujui user.
