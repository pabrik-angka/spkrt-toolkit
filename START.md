# START - Pintu Masuk Semua Agent

> Baca file ini PERTAMA di setiap sesi baru.

## Project

- **Nama:** SPKRT Toolkit
- **Tujuan:** PWA pencarian kode komoditas (kata kunci / scan kamera) dan validasi konsistensi data kuesioner SPKRT 2027 berbasis rule .json, deploy di GitHub Pages, database dan rule tersimpan lokal.
- **Stack:** TypeScript + Vite + React + Tailwind 4 + shadcn/ui (Base UI) + PWA di branch `main` (`D-059`, `D-073`, `D-076`). File aturan stack: tidak ada.
- **Status (satu-satunya sumber status, maks 5 baris pendek, hanya Planner yang mengubah; rincian task lewat `list task`):**
  - Fitur selesai: pencarian, scan dokumen, pencarian suara, Lembar Bantu (`T-001`-`T-038`, `T-048`).
  - Migrasi (`D-059`) masuk `origin/main` lewat PR #1 (`1e6f3e2`); deploy sudah dicek user; Release aplikasi sekarang `v8`; update aplikasi dari `v7` ke `v8` sudah berhasil (dikonfirmasi user).
  - Kerja di `main` (`D-076`); `T-060`-`T-065` selesai (`T-064`: `ee19f42`, `c2de3bc`); `T-039` selesai (`b16126b`); `T-040` selesai (`1207e3b`), `T-068` selesai (`1aab68f`), `T-070` selesai (`4f8b755`, `D-083`), `T-069` selesai (`f5199c0`, `D-082`); `T-071` selesai (`a5d0b46`), `T-072` selesai (`16331a8`, `D-084`); `T-042`-`T-047` `blocked`; `T-049` ter-commit (`459ae46`); `T-066` (`D-078`) selesai (`59e035d`); `T-067` (`D-079`) selesai (`c1574f6`); `T-073` selesai (`923f29b`), `T-074` selesai (`723c0d9`) (`D-085`); `T-075` selesai (`71d3a6b`, `D-086`), `T-076` selesai (`5b618c2`, `D-087`, `D-088`); `T-077` selesai (`861127a`, `D-097`), `T-090` selesai (`90a7b7b`, `D-098`; keduanya belum di-push); `T-089` selesai (`87f746e`, `D-100`), `T-078` selesai (`7b34128`), `T-079` selesai (`98eca94`); `T-093` selesai (`2ec8e3f`), `T-094` selesai (`a0993f1`), `T-095` selesai (`479b95f`) (`D-102`); `T-041` selesai (`524cc9f`, `D-103`); `T-081` selesai (`eb62c25`, `D-105`); `T-096` selesai (`fe72f22`, `D-106`); `T-085` selesai (`3b61e5b`, `D-107`, `D-108`); `T-086` selesai (`4e913f3`, `D-110`); `T-097` selesai (`6fd2a35`, `D-111`); `T-087` selesai (`5ac0846`, `D-112`); `T-098` selesai (`33597a1`, `D-113`); `T-088` selesai (`6ff18b4`, `D-089`, `D-115`); `T-099` selesai (`94eddb1`); `T-100` `todo`, handoff terkirim ke Coder (`D-116`); `T-080`, `T-082`-`T-084` `blocked`.
  - Lulus uji user: `T-028`, `T-033`, `T-034`, `T-029`, `T-073`, `T-074`. Belum terbukti: uji HP teks sementara suara; workflow `T-058` dan CI `T-059`.

## Protokol (WAJIB)

1. Tentukan role dari instruksi user (Planner / Coder / Reviewer). Jika tidak disebut, tanyakan.
2. Baca `.agents/roles/<role>.md`, `.rules/core.md`, `.memory/index.md` (dan file aturan stack bila ada) dalam SATU balasan.
3. Jalankan `node tools/memory.mjs resume <role>`, lalu `node tools/memory.mjs list task`.
4. Kerjakan hanya task milik role-mu, mengikuti "Alur kerja" di file role tanpa melewati satu langkah pun.
5. Jangan membaca seluruh repo. Buka file lain hanya jika task membutuhkannya.
6. Task yang menyentuh tampilan, komponen UI, atau PWA: baca dan ikuti `.rules/ui.md` sebelum menulis handoff, kode, atau review (`D-073`).

## Mode Satu-Chat (opsional)

Jika semua role dijalankan di satu chat:

1. Role berganti hanya jika user menyebutnya eksplisit (mis. "Sekarang kamu Reviewer").
2. Saat berganti, ulangi Protokol langkah 2 dan 3 untuk role baru (file yang sudah dibaca di chat ini tidak perlu dibaca ulang). Hak tulis HANYA mengikuti role aktif. Satu giliran, satu role.
3. Reviewer yang menilai pekerjaan Coder di chat yang sama adalah `self-review`: tandai di laporan, jalankan test sendiri, dan sarankan chat baru untuk perubahan berisiko tinggi.

## Peta File

File "setiap sesi" ada di Protokol langkah 2 dan 3.

| File | Kapan dibaca |
| --- | --- |
| `.rules/ui.md` | Task menyentuh tampilan, komponen UI, atau PWA |
| `.rules/web-testing.md` | Saat akan menguji web (lihat `.rules/core.md`, Pengujian web) |
| `.rules/protocol-inbox.md` | Saat akan mengirim handoff, memakai jalur cepat, atau rollback |
| File lain di `.memory/` dan `.docs/` | Lihat `.memory/index.md`; buka hanya yang relevan |
