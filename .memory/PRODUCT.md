# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

TypeScript, Vite, React, Tailwind 4, PWA; komponen dasar `shadcn/ui` (Base UI), registry pelengkap (mis. ReUI, KokonutUI, Magic UI) hanya untuk kasus tertentu atas keputusan user dan review agent (`D-059`, `D-069`, `D-073`). Mode terang dan gelap mengikuti perangkat secara bawaan dan dapat dialihkan petugas. Deploy ke GitHub Pages.

Migrasi berjalan di branch `migrasi-vite`; `main` masih HTML + JS + DaisyUI sampai T-058. Perilaku produk tidak berubah.

## Users

Petugas lapangan survei yang memegang kuesioner VPKRT27-LK dan VPKRT27-S dan perlu menemukan kode komoditas beserta letak halamannya dengan cepat. Antarmuka menyesuaikan preferensi terang/gelap perangkat secara bawaan dan menyediakan pengalih mode terang/gelap sesuai kenyamanan petugas di lapangan maupun dalam ruangan.

## Product Purpose

SPKRT Toolkit adalah PWA untuk (1) mencari kode komoditas dari master data lewat kata kunci dan menjelajahi hierarkinya, dengan hasil berupa kode komoditas dan letak halaman di kuesioner; (2) Scan Dokumen: memotret tabel komoditas tulisan tangan, membacanya dengan Gemini, lalu mencocokkannya ke kode 10 digit di database lokal untuk diperiksa petugas (D-032, D-033; layar dikerjakan di T-018); (3) fase lanjut: rekomendasi pengecekan dan validasi konsistensi isian kuesioner dari rule .json yang bisa diperbarui. Sukses: petugas mendapat kode yang benar tanpa membuka kuesioner halaman demi halaman.

## Positioning

Pencarian kode komoditas yang terhubung langsung ke letak halaman kuesioner VPKRT27, bekerja offline karena database disimpan di perangkat.

## Operating Context

Dipakai di ponsel, di lapangan dengan jaringan lemah atau tanpa jaringan. Database master (SQLite, 5,14 MB) diunduh dari GitHub Pages lalu disimpan lokal; pencarian tidak boleh menunggu pengecekan versi (D-018). Scan Dokumen membutuhkan internet; Cari Kode tetap offline. Versi aplikasi terpasang dibandingkan dengan rilis terbaru di GitHub (dicek paling sering sekali per jam saat online, gagal secara diam); aplikasi hanya diperbarui lewat tombol "Update aplikasi" yang membutuhkan internet, dan shell tidak lagi diperbarui sendiri di latar belakang (D-045). Bahasa antarmuka: Indonesia.

## Capabilities and Constraints

- 3.213 kode komoditas dengan pemetaan halaman; hierarki 12 KELOMPOK dengan turunannya.
- Status halaman wajib dibedakan: Pasti (exact), Rentang Kelas (fallback_kelas), Rentang Kategori (derived), Tidak tercetak (none).
- Hasil cari menampilkan kandidat baris kualitas (kode 10 digit) di atas baris komoditas yang diurutkan menurut kedekatan kata kunci (D-051); ketukan membuka variasi kualitas komoditas induknya dan tombol Salin kode (atau tombol Pilih langsung pada mode pilih manual).
- Tanpa backend dan tanpa autentikasi pada fase awal. API key Gemini diketik di tiap HP dan disimpan di perangkat; tidak masuk repo atau cache service worker (D-032).
- Scan Dokumen: hanya hasil crop area tabel yang dikirim ke Google; identitas wilayah dan responden tidak boleh ikut. Kode tidak pernah dikarang AI, dan terisi otomatis hanya bila tepat satu calon cocok persis (D-032, D-033).
- Ikon kamera berada di dalam kotak cari pada layar Cari Kode utama dan membuka Scan Dokumen bila pengait `onScan` diberikan (penyambungan di T-018); tanpa `onScan`, menyentuhnya hanya memunculkan "Scan Kamera segera hadir" sesaat tanpa mengubah daftar atau kueri; sedangkan pada mode pemilihan kode manual (`onPick` dari `"Pilih manual"` Scan Dokumen), ikon kamera dan keterangannya dihilangkan agar antarmuka pencarian tetap bersih, sementara ikon mikrofon tetap dipasang di ujung kanan kotak cari (D-022, D-033 butir 3f, D-042, D-046, D-052).
- Pencarian suara (D-046, D-052): pada kotak cari di layar Cari Kode utama (tombol mikrofon di kiri ikon kamera) maupun pada mode pemilihan kode manual `onPick` (tombol mikrofon di ujung kanan), pencarian memakai Web Speech API (`lang = "id-ID"`, khusus online; offline atau peramban tanpa dukungan tetap memakai ketik dengan toast pemberitahuan). Pemakaian pertama menampilkan informasi persyaratan peramban, izin mikrofon, dan privasi sebelum merekam; dialog rekam menampilkan ikon mikrofon beraura sebagai tanda perangkat sedang mendengarkan; hasil final mengisi kotak cari dan langsung mencari.
- Sudah diputuskan: hierarki berupa daftar polos tanpa kartu, mode terang/gelap dengan pengalih di header, tanpa ilustrasi hero (D-020, D-069).
- Versi dan update aplikasi (D-045): kaki drawer menampilkan "SPKRT Toolkit {versi}"; bila rilis terbaru di GitHub berbeda dari versi terpasang, muncul label "Versi {latest} tersedia" dan tombol "Update aplikasi". Batasan yang diterima: update mengambil isi situs saat itu, jadi bisa memuat push yang belum dirilis, dan nomor versi hanyalah label rilis, bukan jaminan isi identik (butir 4); push tanpa Release tidak sampai ke HP yang sudah terpasang kecuali `SHELL_VERSION` naik (butir 5). Update yang terputus di tengah jalan harus meninggalkan shell lama utuh.
- Lembar Bantu Dokumen S (D-054, D-055, D-057): layar `panel-s` mendukung pengelolaan RT per triwulan, tabel ART tersimpan otomatis (13 kolom angka, tanpa nama/alamat), evaluasi 15 aturan Blok IV.1 + penandaan "Sudah dicek" pada peringatan, rekap RT dengan pelaporan sel `?` belum pasti, status penyimpanan bertingkat (`utama`, `cadangan`, `gagal`), ekspor darurat (unduh/salin JSON RT), dan peringatan `beforeunload` saat ada perubahan belum tersimpan.
- Scan Blok IV.1 di Dokumen S (D-054, D-055): foto atau galeri, crop tanpa kolom Nama, baca kolom (3)-(15) dengan Gemini (API key sama dengan Scan Dokumen). Hasilnya draf di memori layar: diperiksa dan dikoreksi petugas, disimpan hanya lewat modal konfirmasi (mengganti semua baris RT dan mengosongkan tanda dicek), dan hilang bila halaman dimuat ulang. Pindah RT atau periode saat ada draf meminta konfirmasi buang.
- Bentrok versi RT (D-058, D-078): bila versi utama dan salinan cadangan berbeda, kotak bentrok (`s-conflict`) meminta petugas memilih versi. Edit RT itu terkunci selama pilihan diproses agar tidak menimpa versi yang dipilih. Sesudah penyimpanan utama pulih di sesi yang sama (D-079), isian sesi itu tidak menimpa versi utama secara diam-diam: versi utama tampil kembali bersama kotak bentrok tanpa muat ulang halaman.

## Brand Commitments

Tidak ada logo atau identitas resmi yang dikonfirmasi. Keputusan yang mengikat: komponen dasar `shadcn/ui` (Base UI), registry pelengkap hanya untuk kasus tertentu atas keputusan user dan review agent, dengan mode terang dan gelap (`D-069`, `D-073`). Arah visual awal disiapkan lewat `ui-ux-pro-max` dan konsistensinya dijaga `impeccable`. Aplikasi Sibaku dipakai sebagai referensi arah visual saja; ilustrasi dan merek Sibaku tidak dipakai ulang. Rincian visual ada di `DESIGN.md`. Pengecualian warna di luar tema hanya tiga ikon PNG: `camera.png` (D-022), `search.png` (D-023), dan `mic.png` (D-046).

## Evidence on Hand

Master data dan pemetaan halaman nyata (`data/hierarchy.json`, `data/mapping_halaman.json`, DB SQLite hasil pipeline). Belum ada data pemakaian, testimoni, atau uji coba lapangan; jangan dikarang.

## Product Principles

1. Kode dan halaman ditemukan dalam satu-dua ketukan.
2. Offline adalah kondisi normal, bukan kasus pinggiran (kecuali Scan Dokumen, yang butuh internet).
3. Jujur soal ketidakpastian halaman: rentang tidak boleh terlihat seperti halaman pasti.
4. Terbaca di bawah sinar matahari maupun kondisi redup; mendukung mode terang dan gelap dengan kontras >= 4,5:1.
5. Bahasa dan istilah mengikuti kuesioner yang dipegang petugas.

## Accessibility & Inclusion

Terbaca di luar ruangan maupun dalam ruangan (kontras tinggi di mode terang dan gelap; teks kecil minimal 4,5:1). Target sentuh nyaman untuk satu tangan. Warna tidak menjadi satu-satunya pembeda status halaman (selalu disertai label teks). Ikon kamera punya area sentuh 44 x 44 px dan `aria-label` yang menyebut statusnya; keterangan teksnya memenuhi kontras 4,5:1. Tombol mikrofon pada kotak cari (layar utama maupun mode `onPick`) memiliki area sentuh 44 x 44 px dengan `aria-label="Cari dengan suara"`, dan teks sementara pada dialog rekam memakai `aria-live="polite"`. Tombol menu, tombol cek database, dan pengalih tema di header, serta setiap item menu dan ringkasan collapse ("Lembar Bantu") di drawer, masing-masing memiliki area sentuh >= 44 x 44 px dan `aria-label` atau label yang jelas.
