# Scan Dokumen: Tindak Lanjut Review T-020 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengunci dengan tes bahwa `kode` bertipe angka ditolak oleh `normalizeRow`, dikerjakan sebagai bagian `T-018`.

**Architecture:** Tidak ada perubahan kode produksi; `pages/scan/rows.js` sudah benar. Satu elemen ditambahkan ke tes yang ada. Plan ini adalah adendum untuk Task 3 di `docs/superpowers/plans/2026-12-15-scan-dokumen.md`, bukan penggantinya.

**Tech Stack:** Node 22 `node:test`, PowerShell.

**Spec:** `docs/superpowers/specs/2026-12-15-scan-dokumen-design.md`; keputusan `D-035` butir 1b dan `D-037`.

## Global Constraints

- `kode` dipertahankan hanya bila string 10 digit dan `lk` serta `s` objek biasa (`D-035` butir 1b).
- Jangan menulis path `C:\Users\<nama>` di kode, skrip, atau handoff. Folder sementara: `[IO.Path]::GetTempPath()`; folder home: `[Environment]::GetFolderPath('UserProfile')`; di Node: `os.tmpdir()`, `os.homedir()` (`D-037`).
- `run_command` memakai shell `powershell`. `$env:TEMP` diblokir LocalBridge dan `cmd` dengan `%TEMP%` menggantung (laporan Reviewer T-020).

## Review Focus

Diperiksa: tidak ada kelas input baru. Nilai non-string lain (misalnya array berisi string 10 digit) ditolak oleh pemeriksaan `typeof` yang sama.

## Urutan tahap

1. User atau Reviewer meng-commit dokumen yang masih untracked (`docs/superpowers/plans`, `docs/superpowers/specs`) beserta perubahan `.memory/`.
2. Coder mengerjakan `T-017` (handoff sudah ada di `.agents/inbox/coder.md`, tidak berubah).
3. Planner mengirim handoff `T-018` setelah `T-017` `done`, dengan `tests/test_scan_rows.test.js` (ubah) masuk daftar File disentuh.

---

### Task 1: Tes `kode` bertipe angka (bagian dari `T-018`)

**Files:**
- Test: `tests/test_scan_rows.test.js` (ubah)

**Interfaces:**
- Consumes: `createStore(storage).loadDraft()` dan `normalizeRow(raw)`, sudah ada sejak `T-020`.
- Produces: tidak ada antarmuka baru.

- [ ] **Step 1: Tambah elemen ke tes `store: kode dipertahankan hanya bila 10 digit dengan lk dan s objek biasa`**

Di array `draft`, sebagai elemen terakhir:

```js
{ kode: 1234567890, lk, s },
```

Assert yang ada (`rows.slice(1)` harus `[null, null, null]`) sudah mencakupnya.

- [ ] **Step 2: Jalankan tes**

Run: `node --test tests/test_scan_rows.test.js`
Expected: `# fail 0`, jumlah tes tidak bertambah.

- [ ] **Step 3: Buktikan tes tidak hampa pada salinan di luar repo**

```powershell
$d = Join-Path ([IO.Path]::GetTempPath()) 'spkrt-mut-t018'
New-Item -ItemType Directory -Force "$d\pages\scan","$d\tests" | Out-Null
Copy-Item pages\scan\*.js "$d\pages\scan\"
Copy-Item tests\test_scan_rows.test.js "$d\tests\"
$u = New-Object Text.UTF8Encoding $false
$r = "$d\pages\scan\rows.js"
[IO.File]::WriteAllText($r, [IO.File]::ReadAllText($r, $u).Replace('typeof source.kode === "string" && ', ''), $u)
node --test "$d\tests\test_scan_rows.test.js"
Remove-Item -Recurse -Force $d
```

Expected: `# fail 1` pada tes di Step 1.

- [ ] **Step 4: Commit**

Ikut commit `T-018` oleh Reviewer (satu commit per task); tidak ada commit terpisah.
