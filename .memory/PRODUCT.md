# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

HTML + JS + CSS + DaisyUI 5 + Tailwind 4 (CDN, pin versi), PWA, tanpa bundler atau build step (D-001, D-004, D-010, D-016). Tema DaisyUI `corporate` sebagai satu-satunya tema. Deploy ke GitHub Pages.

## Users

Petugas lapangan survei yang memegang kuesioner VPKRT27-LK dan VPKRT27-S dan perlu menemukan kode komoditas beserta letak halamannya dengan cepat. Tidak semua petugas nyaman dengan mode gelap, jadi antarmuka hanya tersedia dalam mode terang, termasuk di perangkat yang memakai mode gelap.

## Product Purpose

SPKRT Toolkit adalah PWA untuk (1) mencari kode komoditas dari master data lewat kata kunci (kamera pada fase lanjut; saat ini hanya ikon di dalam kotak cari, keterangan "segera hadir" muncul saat disentuh, D-022) dan menjelajahi hierarkinya, dengan hasil berupa kode komoditas dan letak halaman di kuesioner; (2) fase lanjut: rekomendasi pengecekan dan validasi konsistensi isian kuesioner dari rule .json yang bisa diperbarui. Sukses: petugas mendapat kode yang benar tanpa membuka kuesioner halaman demi halaman.

## Positioning

Pencarian kode komoditas yang terhubung langsung ke letak halaman kuesioner VPKRT27, bekerja offline karena database disimpan di perangkat.

## Operating Context

Dipakai di ponsel, di lapangan dengan jaringan lemah atau tanpa jaringan. Database master (SQLite, 5,14 MB) diunduh dari GitHub Pages lalu disimpan lokal; pencarian tidak boleh menunggu pengecekan versi (D-018). Bahasa antarmuka: Indonesia.

## Capabilities and Constraints

- 3.213 kode komoditas dengan pemetaan halaman; hierarki 12 KELOMPOK dengan turunannya.
- Status halaman wajib dibedakan: Pasti (exact), Rentang Kelas (fallback_kelas), Rentang Kategori (derived), Tidak tercetak (none).
- Hasil yang cocok di kualitas digabung ke komoditas induknya; tap membuka variasi kualitas dan tombol Salin kode.
- Tanpa backend dan tanpa autentikasi pada fase awal.
- Ikon Scan Kamera berada di dalam kotak cari dan belum aktif. Menyentuhnya hanya memunculkan keterangan "Scan Kamera segera hadir" sesaat, tanpa mengubah daftar atau kueri (D-022).
- Belum diputuskan: bentuk daftar hierarki (kartu atau daftar polos; menunggu Planner atas D-016), ilustrasi hero, dan cara memuat tema `corporate` (salin blok variabel ke `css/app.css` atau `themes.css`).

## Brand Commitments

Tidak ada logo atau identitas resmi yang dikonfirmasi. Keputusan yang mengikat: hanya mode terang dan tema DaisyUI `corporate`; komponen mengikuti DaisyUI. Aplikasi Sibaku dipakai sebagai referensi arah visual saja; ilustrasi dan merek Sibaku tidak dipakai ulang. Rincian visual ada di `DESIGN.md`. Pengecualian warna di luar tema `corporate` hanya dua ikon PNG: `camera.png` (D-022) dan `search.png` (D-023).

## Evidence on Hand

Master data dan pemetaan halaman nyata (`data/hierarchy.json`, `data/mapping_halaman.json`, DB SQLite hasil pipeline). Belum ada data pemakaian, testimoni, atau uji coba lapangan; jangan dikarang.

## Product Principles

1. Kode dan halaman ditemukan dalam satu-dua ketukan.
2. Offline adalah kondisi normal, bukan kasus pinggiran.
3. Jujur soal ketidakpastian halaman: rentang tidak boleh terlihat seperti halaman pasti.
4. Terbaca di bawah sinar matahari; mode terang saja, satu tema untuk semua petugas.
5. Bahasa dan istilah mengikuti kuesioner yang dipegang petugas.

## Accessibility & Inclusion

Terbaca di luar ruangan (kontras tinggi pada mode terang; teks kecil minimal 4,5:1). Target sentuh nyaman untuk satu tangan. Warna tidak menjadi satu-satunya pembeda status halaman (selalu disertai label teks). Ikon kamera punya area sentuh 44 x 44 px dan `aria-label` yang menyebut statusnya; keterangan teksnya memenuhi kontras 4,5:1.
