# START - Pintu Masuk Semua Agent

> Baca file ini PERTAMA di setiap sesi baru.

## Project

- **Nama:** SPKRT Toolkit
- **Tujuan:** PWA pencarian kode komoditas (kata kunci / scan kamera) dan validasi konsistensi data kuesioner SPKRT 2027 berbasis rule .json, deploy di GitHub Pages, database dan rule tersimpan lokal.
- **Stack:** TypeScript + Vite + React + Tailwind 4 + shadcn/ui (Base UI) + PWA di branch `migrasi-vite` (`D-059`, `D-073`); `main` masih HTML + JS + DaisyUI tanpa build. File aturan stack: tidak ada.
- **Status (satu-satunya sumber status, maks 5 baris pendek, hanya Planner yang mengubah; rincian task lewat `list task`):**
  - Fitur di `main` selesai: pencarian, scan dokumen, pencarian suara, Lembar Bantu (`T-001`-`T-038`, `T-048`).
  - Migrasi (`D-059`): `T-050`-`T-053` dan `T-059` selesai; `T-054` dikerjakan Coder; berikutnya `T-057`, `T-055`, `T-056`, `T-058`.
  - `T-039`-`T-047` dan `T-049` `blocked`; Memory JSON dan pindah device selesai (`T-060`-`T-063`).
  - Belum terbukti: uji HP `T-028`, `T-033`, `T-034`, teks sementara suara; jalur update `T-029` (`D-049`); CI `T-059`; skenario lama `search`/`scan`/`lembar`/`pwa`.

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
