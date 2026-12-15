# START - Pintu Masuk Semua Agent

<!-- Template version: tidak ada file VERSION ditemukan di workspace ini -->

> Baca file ini PERTAMA di setiap sesi baru.

## Project (ISI SAAT INISIALISASI)

- **Nama:** SPKRT Toolkit
- **Tujuan:** Aplikasi web PWA untuk pencarian kode komoditas (kata kunci / scan kamera) dan validasi konsistensi data kuesioner SPKRT 2027 berbasis rule .json, deploy di GitHub Pages dengan database & rule tersimpan lokal.
- **Stack:** HTML + JS + CSS + DaisyUI + PWA + Zero Build (file aturan stack: tidak ada)
- **Status saat ini (satu-satunya sumber status, maks 5 baris, hanya Planner yang mengubah):**
  - T-001 s/d T-005 done (mapping, SQLite + hierarchy.json, audit, dan test negatif selesai di commit e3edc5e). Rencana Jalur A (Pencarian & Drill-down PWA) dikunci di D-016 dan dipecah ke T-006..T-010.
  - T-006 s/d T-010 dan T-011 s/d T-014 done (DB Worker, Sync Manager, formatter/drill-down, UI Search-first, ikon Scan Kamera, ikon filter kualitas, kode kualitas 3 digit, PWA shell offline; semua di-commit dan diverifikasi Reviewer). Jalur A selesai; belum diuji di HP (installability Android, subpath GitHub Pages).
  - Sisa: T-015 (ikon aplikasi PNG, D-027 dan D-028; todo, handoff sudah di inbox Coder). Koreksi uji offline SW di D-028 dan `.rules/web-testing.md`.

## Protokol (BAGIAN TETAP, jangan diubah setelah inisialisasi)

1. Tentukan role dari instruksi user (Planner / Coder / Reviewer).
2. Baca semua file bertanda **Setiap sesi** di Peta File di bawah dalam SATU balasan (panggilan `read_file` yang saling bebas digabung, bukan satu per satu), ditambah file aturan stack dari baris Stack di atas (jika ada). Khusus file inbox, baca hanya bagian di atas `## Arsip` (caranya di `.rules/core.md`, bagian Handoff dan Inbox).
3. Kerjakan hanya task milik role-mu, mengikuti langkah di `.agents/roles/<role>.md` secara berurutan tanpa melewati satu pun. Hak tulis, bukti selesai, laporan, dan keamanan perintah diatur di `.rules/core.md`.
4. Jangan membaca seluruh repo. Buka file lain di Peta File atau file kode hanya jika task membutuhkannya.
5. Tunggu hasil sebuah aksi sebelum aksi lain yang bergantung padanya (detail di `.rules/core.md`, bagian Keamanan Perintah).

## Mode Satu-Chat (opsional)

Jika semua role dijalankan di satu chat:

1. Role berganti hanya jika user menyebutnya eksplisit (mis. "Sekarang kamu Reviewer").
2. Saat berganti, ulangi langkah 2 Protokol untuk role baru. Hak tulis HANYA mengikuti role aktif; hak role sebelumnya gugur. Satu giliran, satu role.
3. Reviewer yang menilai pekerjaan Coder di chat yang sama adalah `self-review`: tandai itu di laporan, jalankan test sendiri, dan sarankan user membuka chat baru untuk perubahan berisiko tinggi.

## Peta File

| File | Kapan dibaca |
| --- | --- |
| `.agents/roles/<role>.md`, `.agents/inbox/<role>.md`, `.memory/tasks.md`, `.memory/index.md`, `.rules/core.md` | **Setiap sesi** |
| `.rules/protocol-inbox.md` | Hanya saat handoff, rollback, atau jalur cepat |
| File lain di `.memory/` dan `.docs/` | Lihat `.memory/index.md`; buka hanya yang relevan dengan task |
