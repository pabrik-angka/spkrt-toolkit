# Memory JSON dan Checkpoint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development atau
> superpowers:executing-plans, task demi task. Langkah memakai checkbox (`- [ ]`).

**Goal:** Task, keputusan, dan inbox tersimpan sebagai JSON yang dibaca per record, dengan checkpoint step yang dijaga skrip.

**Architecture:** Satu CLI `tools/memory.mjs` adalah satu-satunya pembaca dan penulis berkas JSON. Konversi dari
`.md` dilakukan sekali oleh perintah `migrate` yang memeriksa keutuhan sebelum menulis.

**Tech Stack:** Node 22.20 (ESM, hanya modul bawaan), `node --test`, git.

**Spec:** `docs/superpowers/specs/2026-12-22-memory-hybrid-design.md`

## Global Constraints
- Tanpa dependensi dan tanpa `package.json` baru.
- Tiap berkas satu array JSON valid, satu record per baris; UTF-8 tanpa BOM, akhir baris `\n`.
- Semua keputusan tetap di `.memory/decisions.json`; tidak ada arsip keputusan.
- Penolakan: exit 1, pesan satu baris di stderr, tidak ada berkas berubah.
- Akar berkas = env `MEMORY_ROOT`, bawaan akar repo.
- Tes hanya menjalankan CLI sebagai proses (tanpa `import` dari alat), agar aman saat tes dikonversi ke `.ts`.
- Ubah di `main`; sebelum T-050, bawa ke `migrasi-vite`. Commit per task oleh Reviewer, diawali `T-060:`.

## Review Focus
1. Berkas input ber-BOM (PowerShell `Set-Content -Encoding UTF8`): diterima, BOM dibuang.
2. Teks berisi `|`, tanda kutip, backslash, atau baris baru: kembali persis lewat `get`, tetap satu record per baris.
3. Rename gagal `EPERM` karena sinkronisasi Drive: coba ulang 5 kali, lalu gagal tanpa merusak berkas lama.
4. Berkas JSON rusak atau konflik merge: semua perintah tulis menolak dan menyebut nama berkas.
5. Dua entri aktif ber-ID sama pada satu role: perintah `step` menolak, bukan memilih salah satu.

---

### Task 0: Izin (Planner, dengan persetujuan user)
**Files:** Modify: `.agents/roles/coder.md`

- [x] Coder boleh menulis `tools/memory.mjs` dan `tests/test_memory.test.js`; kirim handoff T-060 ke inbox Coder di atas T-050.

### Task 1: Baca dan tulis record
**Files:** Create: `tools/memory.mjs`, `tests/test_memory.test.js`

**Interfaces:** Produces:
- `get <ID>`, `find <kata>`, `list task`, `list inbox <role>`: cetak JSON record, satu per baris.
- `add decision|task <berkas.json>`; `task status <ID> <status>` (`done` memindahkan ke `tasks-archive.json`).
- `inbox send <role> <berkas.json>`, `inbox status <role> <ID> <status>`, `check`.
- Status task: `todo|in-progress|blocked|done`; status inbox: `todo|in-progress|blocked|ditutup`.
- Bentuk record: bagian "Bentuk data" di spec.

- [ ] Tulis tes (pembantu `run(root, ...args)` memakai `spawnSync(process.execPath, ["tools/memory.mjs", ...args], {env: {...process.env, MEMORY_ROOT: root}})`, root dari `mkdtempSync`):
  - `get mengembalikan teks persis`: `add decision` dengan `keputusan` = `a|b "c" \ d\ne`; `get D-001` sama persis; berkas berisi 3 baris (`[`, record, `]`).
  - `ID ganda ditolak`: `add` kedua exit 1, isi berkas tidak berubah.
  - `task done terarsip`: hilang dari `tasks.json`, ada di `tasks-archive.json`.
  - `input ber-BOM diterima`.
  - `berkas rusak menolak tulis`: `tasks.json` = `[,`; `add task` exit 1, stderr memuat `tasks.json`, isi tetap.
- [ ] `node --test tests/test_memory.test.js`. Expected: FAIL (`tools/memory.mjs` belum ada).
- [ ] Implementasi. Tulis ke `<berkas>.tmp` lalu `renameSync`, ulang 5 kali jarak 200 ms bila `EPERM`.
- [ ] Tes lulus; `node --test` seluruhnya lulus.

### Task 2: Checkpoint dan penolakan
**Files:** Modify: `tools/memory.mjs`, `tests/test_memory.test.js`

**Interfaces:** Consumes: record inbox Task 1. Produces:
- `step add <role> <ID> <berkas.json>` (array teks step), `step start <role> <ID> <n>`,
  `step done <role> <ID> <n> <berkas-bukti>`, `criteria done <role> <ID> <n>`.
- `resume <role>`: entri `in-progress` (bila tidak ada, `todo` teratas), step selesai, step `sedang` atau
  berikutnya, dan baris diawali `PERINGATAN:` bila ada perubahan tanpa step `sedang`.
- `inbox close <role> <ID> <berkas-hasil>`: status `ditutup`, pindah ke `<role>-archive.json`.

- [ ] Tulis tes:
  - `step start kedua ditolak selama ada step sedang` (juga di entri lain role yang sama).
  - `step done ditolak bila belum sedang`; `step done ditolak bila bukti kosong`.
  - `close ditolak bila ada step belum selesai`; `close diizinkan bila blocked`.
  - `send diizinkan bila hanya step terakhir sedang`; `send ditolak bila masih ada step todo`.
  - `entri tanpa langkah tidak bisa ditutup`.
  - `resume menyebut step sedang` sesudah proses `step start` selesai (meniru sesi baru).
  - `resume memperingatkan perubahan tanpa step` (root diberi `git init`, lalu buat satu berkas).
  - `perubahan di .memory tidak memicu peringatan`.
  - `dua entri aktif ber-ID sama ditolak`.
  - `check gagal bila task done punya step belum selesai`.
- [ ] Jalankan. Expected: FAIL pada tes baru.
- [ ] Implementasi; `awal`/`akhir` dari `git -C <root> status --porcelain`, string kosong bila bukan repo git.
- [ ] `node --test` lulus.

### Task 3: Perintah `migrate`
**Files:** Modify: `tools/memory.mjs`, `tests/test_memory.test.js`

**Interfaces:** Produces: `migrate` membaca `.memory/{tasks,decisions}.md` dan `.agents/inbox/*.md`, menulis
semua `.json`, mencetak jumlah record per berkas, dan **tidak** menghapus `.md`.

Fakta sumber:
- `tasks.md`: kolom `ID, Task, Owner, Status, Handoff`; baris `done` ke arsip.
- `decisions.md`: kolom `ID, Keputusan, Alasan, Menggantikan`; ada satu baris dengan `|` di dalam teks, simpan sebagai `{"id","teks"}`.
- Inbox: entri dimulai `## Handoff`; aktif atau arsip ditentukan `- Status:`, bukan posisi
  (`reviewer.md` punya dua heading `## Arsip` dan dua marker).
- Entri aktif: butir `- [ ]`/`- [x]` di bawah `Kriteria selesai:` juga diurai ke `kriteria`.

- [ ] Tulis tes dengan contoh kecil: entri `todo` di bawah `## Arsip` masuk berkas aktif; entri ganda dipertahankan;
  baris keputusan ber-`|` utuh; `teks` sama persis dengan sumber; baris sumber yang tidak masuk record mana pun
  (selain pembuka, header tabel, `## Arsip`, marker) membuat exit 1 tanpa menulis apa pun; `.json` yang sudah ada membuat exit 1.
- [ ] Jalankan (FAIL), implementasi, jalankan (lulus).

### Task 4: Pindah dan aturan (Planner, dengan persetujuan user)
**Files:** Modify: `.rules/core.md`, `.rules/protocol-inbox.md`, `.agents/roles/{planner,coder,reviewer}.md`,
`.memory/index.md`, `START.md`; Delete: `.memory/{tasks,decisions}.md`, `.agents/inbox/{planner,coder,reviewer}.md`

- [ ] Commit keadaan sebelum konversi (titik rollback).
- [ ] `node tools/memory.mjs migrate`, lalu `check`. Expected: jumlah task = 59 + tambahan sejak plan ini; jumlah tiap inbox = jumlah heading `## Handoff` sumbernya.
- [ ] Tambah `langkah` ke entri aktif (T-050 dan lainnya) dengan `step add`.
- [ ] Ubah aturan: `resume` perintah pertama tiap sesi; larangan membuka atau mengedit `.json`; tanda step sebelum dan sesudah; `check` sebelum commit.
- [ ] Sesudah user setuju, hapus `.md` lama; `check` lulus; `search_file` tidak menemukan rujukan `tasks.md`, `decisions.md`, atau `inbox/*.md` di aturan.
- [ ] Commit, lalu bawa ke `migrasi-vite`.
