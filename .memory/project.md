# Project

<!-- Diisi oleh Planner saat inisialisasi (lihat INIT.md). Jaga tetap ringkas. -->

- **Nama:** SPKRT Toolkit
- **Tujuan:** Aplikasi web PWA untuk (1) pencarian kode komoditas dari master data dengan input kata kunci atau scan kamera, hasil berupa kode komoditas + letak halaman di kuesioner VPKRT27-LK dan VPKRT27-S; (2) rekomendasi pengecekan dan validasi konsistensi data antar-isian kuesioner berdasarkan rule .json yang bisa diperbarui; (3) deploy di GitHub Pages dengan database dan rule disimpan juga di local device.
- **Stack:** TypeScript, Vite, React, Tailwind 4, shadcn/ui (Base UI), PWA, deploy lewat GitHub Actions (`D-059`, `D-073`). Sampai migrasi selesai `main` masih Zero Build.
- **Model AI per role:** belum ditentukan

## Ruang lingkup

- Termasuk:
  - Fitur pencarian kode komoditas (kata kunci + scan kamera)
  - Database master komoditas dari `doc/04. Masterkode/` (SQLite atau DuckDB, diambil dari GitHub Pages, disimpan lokal)
  - Validasi konsistensi data kuesioner berdasarkan rule .json (diambil dari GitHub Pages, disimpan lokal)
  - Deploy di GitHub Pages
  - PWA (offline-capable, installable)
- Tidak termasuk:
  - Backend server / API (static only)
  - Autentikasi pengguna (fase awal)

## Status

Status project hanya ada di `START.md` (bagian Project). Jangan menulis status di sini.
