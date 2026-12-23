# Pindah Device Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, dijalankan Coder lalu Reviewer
> sesuai `.agents/roles/`. Coder tidak commit.

**Goal:** User berpindah device lewat GitHub dengan satu perintah di tiap sisi.

**Architecture:** Satu skrip CLI yang bekerja pada repo di direktori kerja saat ini, memanggil `git` dan `npm`.

**Tech Stack:** Node (modul bawaan saja), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-23-pindah-device-design.md` (perilaku dan urutan langkah ada di sana).

## Global Constraints
- Tanpa dependensi dan tanpa `package.json` di `main`.
- `git` dipanggil dengan `execFileSync` dan array argumen (path berisi spasi). Hanya `npm` di Windows yang memakai shell.
- Tidak pernah `--force`, `reset`, `clean`, `stash`, atau `add -A`.
- Penolakan: exit 1, pesan bahasa Indonesia yang menyebut langkah perbaikan.
- Tes tidak menyentuh GitHub: repo sementara dengan remote bare lokal.

## Review Focus
1. Merge atau rebase belum selesai, atau detached HEAD: kedua perintah menolak tanpa mengubah apa pun.
2. Branch baru tanpa upstream: `handoff` memakai `push -u`; `takeoff <branch>` di device lain membuat branch lokal yang melacaknya.
3. Push gagal sesudah commit WIP: exit 1, commit tetap ada, `handoff` ulang mengirimnya.
4. `npm ci` gagal sesudah pull: exit 1 dan pesan meminta menjalankan `npm ci` manual.
5. Argumen salah atau perintah dijalankan di luar repo git: cetak cara pakai atau pesan jelas, exit 1.

### Task 1 (T-063): `tools/device.mjs`
**Files:**
- Create: `tools/device.mjs`, `tests/test_device.test.js`
- Modify: `.gitignore` (hapus baris `.agents/inbox/` dan perbarui komentarnya)

**Interfaces:** Produces: `node tools/device.mjs handoff`, `node tools/device.mjs takeoff [branch]`; exit 0 atau 1.

- [ ] **Step 1: Tulis tes yang gagal.** Pembantu `setup()` membuat remote bare dan dua clone `a`, `b` (set `user.name`, `user.email`), `.gitignore` berisi `node_modules/`, satu berkas terlacak `app.js`. Skrip dijalankan dengan `spawnSync(process.execPath, [SCRIPT, ...args], { cwd })`.

| Nama tes | Assert |
| --- | --- |
| handoff mengirim WIP dan inbox | di branch `kerja`: ubah `app.js`, buat `.agents/inbox/coder.json`; status 0; pesan commit teratas remote `WIP: pindah device`; kedua berkas ada di remote; stdout memuat `takeoff kerja` |
| handoff tanpa perubahan | status 0; jumlah commit tetap |
| handoff menolak untracked | berkas `foto.png`; status 1; output memuat `foto.png`; remote dan HEAD tetap |
| handoff menolak WIP di main | ubah `app.js` di `main`; status 1; HEAD dan remote tetap |
| handoff di main boleh untuk inbox | hanya inbox berubah; status 0; terkirim |
| handoff menolak bila tertinggal | remote maju dari `b`; status 1; tidak ada commit baru di `a` |
| handoff menolak merge belum selesai / detached HEAD | status 1; HEAD tetap |
| push gagal lalu diulang | hook `pre-receive` di remote menolak: status 1, commit WIP ada; hook dihapus: status 0, terkirim |
| takeoff menarik branch baru | `b` menjalankan `takeoff kerja`; status 0; isi `app.js` sama dengan `a`; upstream `origin/kerja` |
| takeoff menolak perubahan lokal | `b` kotor (tracked, lalu untracked); status 1; isi tidak berubah |
| takeoff menolak bercabang | commit di `a` (sudah push) dan di `b`; status 1; HEAD `b` tetap |
| takeoff menjalankan npm ci | `package.json` dan `package-lock.json` tanpa dependensi; output memuat `npm ci` bila lock berubah atau `node_modules/` tidak ada |
| takeoff melewati npm ci | lock tidak berubah dan `node_modules/` ada: output tidak memuat `npm ci`; juga bila tanpa lock |
| npm ci gagal | lock tidak cocok dengan `package.json`; status 1; output memuat `npm ci` |
| argumen salah dan di luar repo | status 1 |

- [ ] **Step 2:** `node --test tests/test_device.test.js`. Expected: FAIL (skrip belum ada).
- [ ] **Step 3:** Tulis `tools/device.mjs` sesuai bagian Perilaku di spec dan Review Focus. Ubah `.gitignore`.
- [ ] **Step 4:** `node --test tests/test_device.test.js` lulus; lalu `node --test tests/*.test.js` lulus.
- [ ] **Step 5:** Handoff ke Reviewer. Reviewer commit `T-063: ...`.
