# START - Pintu Masuk Semua Agent

<!-- Template version: tidak ada file VERSION ditemukan di workspace ini -->

> Baca file ini PERTAMA di setiap sesi baru.

## Project

- **Nama:** SPKRT Toolkit
- **Tujuan:** Aplikasi web PWA untuk pencarian kode komoditas (kata kunci / scan kamera) dan validasi konsistensi data kuesioner SPKRT 2027 berbasis rule .json, deploy di GitHub Pages dengan database & rule tersimpan lokal.
- **Stack:** TypeScript + Vite + React + Tailwind 4 + shadcn/ui (Base UI) + PWA (`D-059`, `D-073`, branch `migrasi-vite`; `main` masih HTML + JS + DaisyUI Zero Build) (file aturan stack: tidak ada)
- **Status saat ini (satu-satunya sumber status, maks 5 baris, hanya Planner yang mengubah):**
  - T-001 s/d T-015 done (mapping, SQLite + hierarchy.json, audit, Jalur A pencarian PWA, ikon aplikasi PNG).
  - T-016 s/d T-026 done (Scan Dokumen, uji HP 1/3-3/3, thinkingLevel MEDIUM + fallback timeout Gemini, Theme Controller + tombol reload bulat + alert privasi + skeleton loading scan di `acd403a`, serta sembunyikan ikon kamera saat `Pilih manual`/`onPick` di `031354e`).
  - T-027, T-031 (`023a2eb`), T-028 (`482c508`), T-029 (versi dan update aplikasi, `ae268b4`), T-032 (`594795c`), T-033 (`8957c22`), dan T-034 (`bc26120`) done; belum teruji penuh di HP: T-028, T-033, dan T-034 (kecepatan dan gulir kata generik "IKAN") dan T-029 (versi di HP cocok dengan Release v2, tetapi jalur update dengan Release baru belum, `D-049`).
  - T-030 pencarian suara done (Putaran 0 `6e379af`, Putaran 1 `8043812`, Putaran 2 `71880fc`; `D-046`, `D-052`, `D-053`); tampilan teks sementara berelipsis belum diuji di HP. Lembar Bantu: T-035 s/d T-038 dan T-048 done; temuan sel `?` diterima tanpa task (`D-063`).
  - Migrasi stack (`D-059`, branch `migrasi-vite`): T-063 done (`d6c7044`, `D-066`); T-050 kerangka Vite done (`9cae346`, kriteria 1 dikecualikan user); T-051 done (`925c69a`, `D-070`, belum di-push; catatan di `.docs/refs/migrasi-vite-catatan.md`); T-059 konversi TypeScript lolos review (`affaa75`; CI belum terbukti, belum di-push; uji lokal Node 26, CI 22.20.0; harness server statis tidak memuat `.ts`, `D-070`); T-052 aset publik & pipeline data done (`82658a8`); tata kelola UI/UX direvisi ke `shadcn/ui` dasar + `ui-ux-pro-max` + `impeccable` (`D-073`) dengan Theme Sky + heading Montserrat lokal (`D-074`); handoff `T-053-revisi` siap untuk Coder (`T-053` s/d `T-058` berikutnya; `T-039` s/d `T-047` dan `T-049` `blocked`). Memory JSON (`D-061`, `D-062`): T-060, T-062, T-061 done (`D-066`).

## Protokol (WAJIB DIPATUHI AGENT)

1. Tentukan role dari instruksi user (Planner / Coder / Reviewer).
2. Baca semua file bertanda **Setiap sesi** di Peta File di bawah dalam SATU balasan (panggilan `read_file` yang saling bebas digabung, bukan satu per satu), ditambah file aturan stack dari baris Stack di atas (jika ada). Task, inbox, dan keputusan tersimpan sebagai JSON; jangan `read_file`: jalankan `node tools/memory.mjs resume <role>` (perintah pertama tiap sesi) lalu `list task`; keputusan diambil dengan `get` atau `find` (lihat `.rules/core.md`, bagian Protokol Memory JSON).
3. Kerjakan hanya task milik role-mu, mengikuti langkah di `.agents/roles/<role>.md` secara berurutan tanpa melewati satu pun. Hak tulis, bukti selesai, laporan, dan keamanan perintah diatur di `.rules/core.md`.
4. Jangan membaca seluruh repo. Buka file lain di Peta File atau file kode hanya jika task membutuhkannya.
5. Tunggu hasil sebuah aksi sebelum aksi lain yang bergantung padanya (detail di `.rules/core.md`, bagian Keamanan Perintah).
6. **Protokol UI/UX (`D-073`):** untuk setiap task yang menyentuh tampilan, komponen UI, atau PWA, wajib baca dan ikuti `.rules/ui.md` (gunakan `shadcn/ui` sebagai komponen dasar, cek komponen terpasang sebelum membuat/menambah, pakai skill library terkait, dan jalankan alur `ui-ux-pro-max` -> `impeccable`).

## Mode Satu-Chat (opsional)

Jika semua role dijalankan di satu chat:

1. Role berganti hanya jika user menyebutnya eksplisit (mis. "Sekarang kamu Reviewer").
2. Saat berganti, ulangi langkah 2 Protokol untuk role baru. Hak tulis HANYA mengikuti role aktif; hak role sebelumnya gugur. Satu giliran, satu role.
3. Reviewer yang menilai pekerjaan Coder di chat yang sama adalah `self-review`: tandai itu di laporan, jalankan test sendiri, dan sarankan user membuka chat baru untuk perubahan berisiko tinggi.

## Peta File

| File | Kapan dibaca |
| --- | --- |
| `.agents/roles/<role>.md`, `.memory/index.md`, `.rules/core.md` | **Setiap sesi** |
| `.rules/ui.md` | Saat task menyentuh tampilan, komponen UI, atau PWA (`D-073`) |
| `.agents/inbox/<role>.json`, `.memory/tasks.json` | **Setiap sesi**, HANYA lewat `tools/memory.mjs` (`resume <role>`, `list task`); jangan dibuka langsung |
| `.memory/decisions.json` | Saat dibutuhkan, HANYA lewat `tools/memory.mjs` (`get`, `find`) |
| `.rules/protocol-inbox.md` | Hanya saat handoff, rollback, atau jalur cepat |
| File lain di `.memory/` dan `.docs/` | Lihat `.memory/index.md`; buka hanya yang relevan dengan task |
