# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

HTML + JS + CSS + DaisyUI 5 + Tailwind 4 (CDN, pin versi), PWA, tanpa bundler atau build step (D-001, D-004, D-010, D-016). Tema DaisyUI `corporate` sebagai satu-satunya tema. Deploy ke GitHub Pages.

## Users

Petugas lapangan survei yang memegang kuesioner VPKRT27-LK dan VPKRT27-S dan perlu menemukan kode komoditas beserta letak halamannya dengan cepat. Tidak semua petugas nyaman dengan mode gelap, jadi antarmuka hanya tersedia dalam mode terang, termasuk di perangkat yang memakai mode gelap.

## Product Purpose

SPKRT Toolkit adalah PWA untuk (1) mencari kode komoditas dari master data lewat kata kunci dan menjelajahi hierarkinya, dengan hasil berupa kode komoditas dan letak halaman di kuesioner; (2) Scan Dokumen: memotret tabel komoditas tulisan tangan, membacanya dengan Gemini, lalu mencocokkannya ke kode 10 digit di database lokal untuk diperiksa petugas (D-032, D-033; layar dikerjakan di T-018); (3) fase lanjut: rekomendasi pengecekan dan validasi konsistensi isian kuesioner dari rule .json yang bisa diperbarui. Sukses: petugas mendapat kode yang benar tanpa membuka kuesioner halaman demi halaman.

## Positioning

Pencarian kode komoditas yang terhubung langsung ke letak halaman kuesioner VPKRT27, bekerja offline karena database disimpan di perangkat.

## Operating Context

Dipakai di ponsel, di lapangan dengan jaringan lemah atau tanpa jaringan. Database master (SQLite, 5,14 MB) diunduh dari GitHub Pages lalu disimpan lokal; pencarian tidak boleh menunggu pengecekan versi (D-018). Scan Dokumen membutuhkan internet; Cari Kode tetap offline. Bahasa antarmuka: Indonesia.

## Capabilities and Constraints

- 3.213 kode komoditas dengan pemetaan halaman; hierarki 12 KELOMPOK dengan turunannya.
- Status halaman wajib dibedakan: Pasti (exact), Rentang Kelas (fallback_kelas), Rentang Kategori (derived), Tidak tercetak (none).
- Hasil yang cocok di kualitas digabung ke komoditas induknya; tap membuka variasi kualitas dan tombol Salin kode.
- Tanpa backend dan tanpa autentikasi pada fase awal. API key Gemini diketik di tiap HP dan disimpan di perangkat; tidak masuk repo atau cache service worker (D-032).
- Scan Dokumen: hanya hasil crop area tabel yang dikirim ke Google; identitas wilayah dan responden tidak boleh ikut. Kode tidak pernah dikarang AI, dan terisi otomatis hanya bila tepat satu calon cocok persis (D-032, D-033).
- Ikon kamera berada di dalam kotak cari dan membuka Scan Dokumen bila pengait `onScan` diberikan (penyambungan di T-018). Tanpa `onScan`, menyentuhnya hanya memunculkan "Scan Kamera segera hadir" sesaat, tanpa mengubah daftar atau kueri (D-022, D-033 butir 3f).
- Sudah diputuskan: hierarki berupa daftar polos tanpa kartu dan tema `corporate` disalin ke `css/app.css`; tanpa ilustrasi hero (D-020).

## Brand Commitments

Tidak ada logo atau identitas resmi yang dikonfirmasi. Keputusan yang mengikat: hanya mode terang dan tema DaisyUI `corporate`; komponen mengikuti DaisyUI. Aplikasi Sibaku dipakai sebagai referensi arah visual saja; ilustrasi dan merek Sibaku tidak dipakai ulang. Rincian visual ada di `DESIGN.md`. Pengecualian warna di luar tema `corporate` hanya dua ikon PNG: `camera.png` (D-022) dan `search.png` (D-023).

## Evidence on Hand

Master data dan pemetaan halaman nyata (`data/hierarchy.json`, `data/mapping_halaman.json`, DB SQLite hasil pipeline). Belum ada data pemakaian, testimoni, atau uji coba lapangan; jangan dikarang.

## Product Principles

1. Kode dan halaman ditemukan dalam satu-dua ketukan.
2. Offline adalah kondisi normal, bukan kasus pinggiran (kecuali Scan Dokumen, yang butuh internet).
3. Jujur soal ketidakpastian halaman: rentang tidak boleh terlihat seperti halaman pasti.
4. Terbaca di bawah sinar matahari; mode terang saja, satu tema untuk semua petugas.
5. Bahasa dan istilah mengikuti kuesioner yang dipegang petugas.

## Accessibility & Inclusion

Terbaca di luar ruangan (kontras tinggi pada mode terang; teks kecil minimal 4,5:1). Target sentuh nyaman untuk satu tangan. Warna tidak menjadi satu-satunya pembeda status halaman (selalu disertai label teks). Ikon kamera punya area sentuh 44 x 44 px dan `aria-label` yang menyebut statusnya; keterangan teksnya memenuhi kontras 4,5:1.
