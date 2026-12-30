# Simpan Hasil Scan ke Dokumen HR dan Dokumen BL Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Petugas dapat menyimpan hasil scan dari Cari Kode -> Scan Dokumen ke Dokumen HR (hari 1–7) atau Dokumen BL (bulan 1–2) melalui `Sheet` simpan dengan guard validasi dan dukungan multi-lembar.

**Architecture:** Model murni HR (`hr-model.ts`) dan BL (`bl-model.ts`) ditambahkan ke `RtDoc` (`versi: 2`) dan disimpan lewat `LembarProvider.saveScanToRt`. Di fitur `scan`, `SCAN_DOC_SPEC` membaca kolom gabungan HR/BL, `save-guard.ts` mengevaluasi guard sumber dan kelompok kode, dan `SaveScanSheet.tsx` memakai ulang `Sheet`/`NativeSelect`/`Button`/`Alert` dari `src/components/ui/` serta disambungkan ke `LembarProvider` lewat `src/app/App.tsx` (menjaga fitur tidak saling impor).

**Tech Stack:** TypeScript, React 19, Tailwind CSS 4, shadcn/ui (Base UI), Vite PWA, `node --test`, Playwright (`node tools/webcheck.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-30-scan-simpan-hr-bl-design.md`

## Global Constraints

- Arsitektur `D-060` (`tests/test_architecture.test.ts`): fitur `scan` tidak mengimpor fitur `lembar`; lapisan `domain/`, `data/`, `services/`, `lib/` tanpa React dan berimpor relatif berakhiran `.ts`; tanpa `any`, `@ts-ignore`, `innerHTML`, `space-x-*`/`space-y-*`.
- UI `.rules/ui.md` & `.memory/DESIGN.md`: target sentuh `>= 44 px` (`min-h-11`), kontras `>= 4,5:1` terang & gelap, status tidak hanya warna, `overscroll-behavior: contain` pada isi scroll Sheet, tanpa paket npm atau komponen UI baru.
- Privasi: hanya hasil crop tabel tanpa identitas responden dikirim ke Gemini; kolom `Keterangan` BL diabaikan pada prompt dan model.
- `KOMODITAS_SPEC` dan `FIELDS` di `src/services/gemini/gemini.ts` tidak berubah.
- Coder tidak commit (`git add` saja; Reviewer yang commit setelah verifikasi). Tiap task UI wajib lulus `npm run typecheck`, `npm test`, `npm run build`, dan `node tools/webcheck.mjs run ... --root dist`.

## Review Focus

1. Bentrok cadangan (`createFallbackBackend` & `LembarProvider`) yang hanya berbeda pada `lk` atau `bl` harus terdeteksi; jika `sameContent` hanya membandingkan `art` dan `dicek`, perubahan HR/BL akan hilang diam-diam saat IDB pulih (diuji di Task 1 & Task 2).
2. Mengganti data BL untuk satu bulan (`replace`) tidak boleh menghapus lembar bulan lain atau `lk`/`art`, dan menambah lembar BL (`append`) harus memakai nomor lembar berikutnya yang unik walau ada nomor lembar yang sebelumnya pernah dihapus (diuji di Task 1 & Task 2).
3. Baris dengan `kode` `01xxxxxxxx` atau `10xxxxxxxx` pada sumber **Dokumen BL**, atau baris dengan `kode` di luar `011–015`/`101` pada sumber **Dokumen HR**, harus ditahan oleh guard agar salah pilih sumber tidak lolos diam-diam (diuji di Task 3 & Task 4).
4. Baris BL dengan `kodeTerbaca` 10 digit dari kotak formulir harus terverifikasi terhadap DB dan tetap dapat diisi otomatis bila kata nama cocok (tanpa terhalang `kualitas === ""`), namun tidak boleh otomatis mengisi kode bila `jenis` bertentangan (diuji di Task 3).
5. Membuka layar awal **Pencarian Kode** tidak boleh mengaktifkan `LembarProvider` (IndexedDB / fetch `blok-iv1.json`) sampai Scan Dokumen benar-benar dibuka (diuji di Task 4).

---

### Task 1: Model HR (`hr-model.ts`), Model BL (`bl-model.ts`), dan `RtDoc` `versi: 2` (`rt-store.ts`)

**Files:**
- Create: `src/features/lembar/domain/hr-model.ts`, `src/features/lembar/domain/bl-model.ts`, `tests/test_lk_model.test.ts`, `tests/test_lembar_bl_model.test.ts`
- Modify: `src/features/lembar/domain/types.ts`, `src/features/lembar/data/rt-store.ts`, `tests/test_lembar_store.test.ts`

**Interfaces:**
- Consumes: `UNREADABLE` dari `./art-model.ts`; `formatNomorRuta` dari `./ruta.ts`.
- Produces (`hr-model.ts`):
  - `export type Hari = 1 | 2 | 3 | 4 | 5 | 6 | 7`
  - `export type HrEntry = { kode: string | null; nama: string; namaKual: string; jumlah: number | null; satuan: string; nilai: number | null; cara: 1 | 2 | null; pasar: 1 | 2 | 3 | 4 | 5 | null }`
  - `export type LkData = { hari: Partial<Record<Hari, HrEntry[]>>; konversi: Record<string, number>; pasar: Record<string, number> }`
  - `splitJumlah(text: unknown): { jumlah: number | null; satuan: string }`
  - `parseRupiah(text: unknown): number | null`
  - `normalizeSatuan(text: unknown): string`
  - `createEmptyLk(): LkData`
  - `normalizeLk(raw: unknown): LkData`
  - `toHrEntries(rows: readonly { kode?: string | null; masterNama?: string; masterKual?: string; jenis?: string; kualitas?: string; jumlah?: string; nilai?: string; cara?: string; pasar?: string }[]): HrEntry[]`
- Produces (`bl-model.ts`):
  - `export type BulanBl = 1 | 2`
  - `export const BL_COLUMNS: readonly ["tgl", "no", "kode", "nama", "jumlah", "satuan", "harga", "nilai", "cara", "pasar"]`
  - `export type BlRow = { tgl: number | "?" | null; no: number | "?" | null; kode: string; nama: string; jumlah: number | "?" | null; satuan: string; harga: number | "?" | null; nilai: number | "?" | null; cara: number | "?" | null; pasar: number | "?" | null }`
  - `export type BlLembar = { bulan: BulanBl; lembar: number; diubah: string; rows: BlRow[] }`
  - `export type BlData = Record<string, BlLembar>`
  - `blKey(bulan: BulanBl, lembar: number): string`
  - `parseInteger(text: unknown): number | "?" | null`
  - `parseJumlah(text: unknown): number | "?" | null`
  - `parseKode(text: unknown): string`
  - `normalizeBlRow(raw: unknown): BlRow`
  - `normalizeBlData(raw: unknown): BlData`
  - `nextBlLembarNumber(bl: BlData, bulan: BulanBl): number`
  - `setBlLembar(rt: RtDoc, bulan: BulanBl, lembar: number, rows: BlRow[], now?: () => Date): RtDoc`
  - `replaceBlBulan(rt: RtDoc, bulan: BulanBl, rows: BlRow[], now?: () => Date): RtDoc`
  - `toBlRows(rows: readonly { tgl?: string; no?: string; kode?: string | null; jenis?: string; kualitas?: string; jumlah?: string; harga?: string; nilai?: string; cara?: string; pasar?: string }[]): BlRow[]`
- Produces (`types.ts` & `rt-store.ts`):
  - `RtDoc` menambah `lk: LkData; bl: BlData;`
  - `EXPORT_VERSION = 2` (impor menerima `1` dan `2`), `sameContent` membandingkan `[art, dicek, lk, bl]`.

- [ ] **Step 1: Tulis tes unit merah (`test_lk_model.test.ts`, `test_lembar_bl_model.test.ts`, dan pembaruan `test_lembar_store.test.ts`)**

Di `tests/test_lk_model.test.ts`:
- `splitJumlah("2 kg") -> { jumlah: 2, satuan: "kg" }`, `"2,5 Kg." -> { jumlah: 2.5, satuan: "kg" }`, `"1/2 kg" -> { jumlah: 0.5, satuan: "kg" }`, `"1.500 gr" -> { jumlah: 1500, satuan: "g" }`, `"secukupnya" -> { jumlah: null, satuan: "secukupnya" }`.
- `parseRupiah("Rp 15.000,-") === 15000`, `parseRupiah("?") === null`.
- `normalizeSatuan("Kilogram") === "kg"`, `"gram"/"gr" -> "g"`, `"liter"/"ltr" -> "l"`.
- `toHrEntries` memakai `masterNama`/`masterKual` dan fallback ke `jenis`/`kualitas`; `cara` di luar `1..2` -> `null`; `pasar` di luar `1..5` -> `null`; baris kosong seluruhnya dibuang.

Di `tests/test_lembar_bl_model.test.ts`:
- `parseInteger("125,000") === 125000`, `"2.500.000" === 2500000`, `"" === null`, `"abc" === "?"`.
- `parseJumlah("1,5") === 1.5`, `"0.25" === 0.25`, `"" === null`, `"kg" === "?"`.
- `parseKode("121 100 5001") === "1211005001"`, `"" === ""`, `"12110O5001" === "?"`.
- `toBlRows` menggabungkan `jenis` + `kualitas` menjadi `nama` maks 120 karakter, membuang `keterangan`, membatasi 200 baris.
- `nextBlLembarNumber`: jika `bl` berisi `"1-1"` dan `"1-3"`, mengembalikan `4`; untuk bulan `2` kosong mengembalikan `1`.
- `replaceBlBulan(rt, 1, rows)` menghapus `"1-1"`, `"1-2"`, menyimpan `"1-1"` baru, dan mempertahankan `"2-1"` serta `art`/`lk` tidak berubah.

Di `tests/test_lembar_store.test.ts`:
- Perbarui ekspektasi kunci `createRt` (baris 137) dan `normalizeRt` (baris 220) agar memuat `lk` dan `bl`, serta ekspektasi `EXPORT_VERSION` `versi: 2` (baris 489, 551 ubah uji versi asing ke `versi: 3`, baris 619).
- Tambah tes: dokumen `versi: 1` tanpa `lk`/`bl` tetap terimpor (`lk` kosong, `bl: {}`); ekspor `versi: 2` pulang-pergi mempertahankan `lk` dan `bl`; dua salinan di `createFallbackBackend` yang hanya berbeda di `lk` atau `bl` tercatat di `conflicts()`.

- [ ] **Step 2: Jalankan tes dan pastikan merah tepat pada modul/fitur baru**

Run: `node --test tests/test_lk_model.test.ts tests/test_lembar_bl_model.test.ts tests/test_lembar_store.test.ts`
Expected: FAIL karena `hr-model.ts`, `bl-model.ts`, dan `lk`/`bl` di `rt-store.ts` belum ada.

- [ ] **Step 3: Implementasikan `hr-model.ts`, `bl-model.ts`, `types.ts`, dan pembaruan `rt-store.ts`**

- Pastikan semua impor di `domain/` dan `data/` relatif berakhiran `.ts` tanpa React.
- Pada `rt-store.ts`: `EXPORT_VERSION = 2`, `parseImport` menerima `data.versi !== 1 && data.versi !== 2`, `sameContent` membandingkan `JSON.stringify([a.art, a.dicek, a.lk, a.bl])`. `normalizeRt` membuang properti di luar model (`nama`, `alamat`, `keterangan`).

- [ ] **Step 4: Jalankan verifikasi**

Run: `npm run typecheck && npm test`
Expected: `typecheck` exit 0; seluruh `tests/*.test.ts` (termasuk `test_architecture.test.ts`) PASS.

- [ ] **Step 5: Stage berkas Task 1**

Run: `git add -- src/features/lembar/domain/hr-model.ts src/features/lembar/domain/bl-model.ts src/features/lembar/domain/types.ts src/features/lembar/data/rt-store.ts tests/test_lk_model.test.ts tests/test_lembar_bl_model.test.ts tests/test_lembar_store.test.ts`

---

### Task 2: `LembarProvider.saveScanToRt`, Ringkasan Bentrok `RtConflict`, dan Ekspor Fitur

**Files:**
- Modify: `src/features/lembar/domain/types.ts`, `src/features/lembar/ui/LembarProvider.tsx`, `src/features/lembar/ui/RtConflict.tsx`, `src/features/lembar/index.ts`
- Create: `tests/test_lembar_save_scan.test.ts`
- Test: `tests/test_lembar_view.test.ts`, `tests/test_architecture.test.ts`

**Interfaces:**
- Consumes: `Hari`, `HrEntry`, `BulanBl`, `BlRow`, `replaceBlBulan`, `setBlLembar`, `nextBlLembarNumber`, `createRt`, `formatNomorRuta`, `TAHUN` (Task 1).
- Produces:
  - `SaveScanPayload` di `types.ts` & diekspor di `src/features/lembar/index.ts`:
    `{ nomorRt: number; source: "hr"; hari: Hari; mode: "append" | "replace"; entries: HrEntry[] } | { nomorRt: number; source: "bl"; bulan: BulanBl; mode: "append" | "replace"; rows: BlRow[] }`
  - `SaveScanResult = { ok: true; id: string } | { ok: false; reason: string }`
  - `LembarApi.saveScanToRt(payload: SaveScanPayload): Promise<SaveScanResult>`
  - `src/features/lembar/index.ts` mengekspor ulang `toHrEntries`, `toBlRows`, `type SaveScanPayload`, `type SaveScanResult`, `type Hari`, `type BulanBl`.

- [ ] **Step 1: Tulis tes merah `tests/test_lembar_save_scan.test.ts`**

Menguji helper murni aplikasi payload simpan scan pada `RtDoc` (ekspor fungsi murni `applyScanPayload(rt: RtDoc, payload: SaveScanPayload, now?: () => Date): RtDoc` dari `LembarProvider.tsx` atau `domain/scan-apply.ts` agar dapat diuji di Node tanpa DOM):
- HR `append`: menambah `entries` ke `lk.hari[2]` yang sudah ada; HR `replace`: mengganti `lk.hari[2]` tanpa mengubah `lk.hari[1]`.
- BL `append`: menambah ke lembar berikutnya (`"1-2"` jika `"1-1"` sudah ada); BL `replace`: menghapus `"1-1"`, `"1-2"`, menyimpan `"1-1"` baru, dan membiarkan `"2-1"` utuh.
- Periksa `LembarProvider.tsx` memiliki `saveScanToRt` (auto-buat RUTA jika `nomorRt` belum ada di `triwulan` aktif, tolak jika `isBlocked(id)`, dan `sameContent` mencakup `lk` serta `bl` pada `acknowledge`).

- [ ] **Step 2: Jalankan tes dan pastikan merah**

Run: `node --test tests/test_lembar_save_scan.test.ts`
Expected: FAIL karena `applyScanPayload` / `saveScanToRt` belum ada.

- [ ] **Step 3: Implementasikan `saveScanToRt`, perbarui `sameContent` di `LembarProvider.tsx`, `RtConflict.tsx`, dan `index.ts`**

- Di `LembarProvider.tsx`:
  - `acknowledge` memakai `[shown.art, shown.dicek, shown.lk, shown.bl]` vs `[utama.art, utama.dicek, utama.lk, utama.bl]`.
  - `saveScanToRt(payload)`: `await gate.promise; await refreshPromiseRef.current;`. Jika `importingRef.current`, kembalikan `{ ok: false, reason: "Sedang mengimpor data." }`. Cari RT dengan `tahun === TAHUN && triwulan === period && Number(rt.nomorRt) === payload.nomorRt`. Jika tidak ada, buat `createRt({ tahun: TAHUN, triwulan: period, nomorRt: formatNomorRuta(payload.nomorRt), now })`, masukkan ke `rtMapRef`, lalu lanjut simpan; jika ada dan `isBlocked(existing.id)`, kembalikan `{ ok: false, reason: ... }`. Simpan lewat `saveRtWith(applyScanPayload(target, payload, now))` dan kembalikan `{ ok: true, id }` (atau `{ ok: false, reason: "Gagal menyimpan data ke perangkat." }` bila `false`).
- Di `RtConflict.tsx`: `summary(rt)` meringkas jumlah baris ART, total entri HR (`lk`), dan jumlah lembar BL (`bl`).

- [ ] **Step 4: Jalankan verifikasi**

Run: `npm run typecheck && npm test`
Expected: `typecheck` exit 0; seluruh `tests/*.test.ts` PASS.

- [ ] **Step 5: Stage berkas Task 2**

Run: `git add -- src/features/lembar/domain/types.ts src/features/lembar/ui/LembarProvider.tsx src/features/lembar/ui/RtConflict.tsx src/features/lembar/index.ts tests/test_lembar_save_scan.test.ts`

---

### Task 3: `SCAN_DOC_SPEC`, Perluasan `ScanRow`, Verifikasi `kodeTerbaca`, dan Modul Murni `save-guard.ts`

**Files:**
- Create: `src/features/scan/domain/save-guard.ts`, `tests/test_scan_save_guard.test.ts`
- Modify: `src/services/gemini/gemini.ts`, `src/features/scan/domain/types.ts`, `src/features/scan/domain/rows.ts`, `src/features/scan/domain/match.ts`, `src/features/scan/data/store.ts`, `tests/test_scan_gemini.test.ts`, `tests/test_scan_rows.test.ts`, `tests/test_scan_match.test.ts`

**Interfaces:**
- Consumes: `FIELDS`, `type TableSpec` (`gemini.ts`); `buildKode`, `formatCommodityCard` (`lib/kode.ts`, `lib/format.ts`).
- Produces:
  - `gemini.ts`: `SCAN_DOC_FIELDS = Object.freeze(["sumber", "tgl", "no", "kode", "jenis", "kualitas", "jumlah", "harga", "nilai", "cara", "pasar"])`, `SCAN_DOC_SPEC: Readonly<TableSpec>`.
  - `scan/domain/types.ts`: `ScanSource = "hr" | "bl"`, `ScanTextField = "no" | "jenis" | "kualitas" | "jumlah" | "nilai" | "cara" | "pasar" | "tgl" | "harga" | "kodeTerbaca"`, `CodeChoice = { kode: string | null; lk: PageBadge | null; s: PageBadge | null; nama?: string; namaKual?: string }`, `ScanRow` (memuat `masterNama`, `masterKual`, `detectedSource`), `SaveTargetRtSummary`, `SaveScanInput`, `SaveScanContext`.
  - `scan/domain/match.ts`: `verifyScannedCode(db: MatchDb, kodeTerbaca: string, jenis: string): Promise<{ auto: Candidate | null; extra: Candidate[] }>`
  - `scan/domain/save-guard.ts`:
    - `detectBatchSource(rows: readonly Pick<ScanRow, "detectedSource" | "tgl" | "harga" | "kodeTerbaca">[]): ScanSource | null`
    - `isHrGroupCode(kode: string): boolean` (`011`–`015`, `101`)
    - `isBlGroupCode(kode: string): boolean` (`02`–`09`, `11`, `12`)
    - `evaluateSaveGuard(input: { rows: readonly ScanRow[]; source: ScanSource | null; detectedSource: ScanSource | null; targetBlocked: boolean }): { blockers: string[]; warnings: string[]; canSave: boolean }`

- [ ] **Step 1: Tulis tes unit merah**

- `tests/test_scan_gemini.test.ts`: `SCAN_DOC_SPEC` beku, `fields` berisi 11 kolom termasuk `sumber`, `tgl`, `kode`, `harga`; prompt menyebut pengabaian kolom `Keterangan` dan pembedaan HR vs BL; `KOMODITAS_SNAPSHOT` tetap identik.
- `tests/test_scan_rows.test.ts`: `createRow` & `normalizeRow` menjaga `tgl`, `harga`, `kodeTerbaca`, `masterNama`, `masterKual`, `detectedSource`; `chooseCode` menyimpan `nama` & `namaKual` ke `masterNama`/`masterKual`; `editField` untuk `"tgl"`, `"harga"`, `"kodeTerbaca"` tidak membatalkan `kode`, sedangkan `"jenis"`/`"kualitas"` membatalkan `kode` dan `masterNama`/`masterKual`; `saveDraft`/`loadDraft` mempertahankan kolom baru tanpa merusak tes lama.
- `tests/test_scan_match.test.ts`: `verifyScannedCode`: kode 10 digit `0742001008` yang ada di DB dengan `jenis` cocok ("BCA") -> `auto` terisi meski `kualitas` kosong; kode yang ada di DB tetapi `jenis` bertentangan ("SABUN MANDI") -> `auto: null` dan kandidat tetap muncul di `extra[0]`; kode tidak ada di DB -> `auto: null, extra: []`.
- `tests/test_scan_save_guard.test.ts`:
  - `detectBatchSource`: semua `"bl"` -> `"bl"`; campur `"hr"` + `"bl"` -> `null`; tanpa label tetapi ada `tgl`/`harga` -> `"bl"`.
  - `evaluateSaveGuard`:
    - `source: null` -> `canSave: false` dengan blocker pilih sumber.
    - ada baris `!row.kode` -> `canSave: false`.
    - `source: "bl"` dengan kode `0111001001` atau `1011001001` -> `canSave: false` (blocker kelompok `01/10`).
    - `source: "hr"` dengan kode `0742001008` -> `canSave: false` (blocker luar kelompok `011–015, 101`).
    - `targetBlocked: true` -> `canSave: false`.
    - `source: "hr"` ketika `detectedSource === "bl"` dengan kode valid HR -> `canSave: true` dan `warnings` memuat peringatan mismatch sumber.
    - `source: "hr"` dengan `cara: "3"` atau `jumlah: "secukupnya"` -> `canSave: true` dan `warnings` terisi.
    - `source: "bl"` dengan `tgl: ""` atau `harga: ""` atau `cara: "7"` -> `canSave: true` dan `warnings` terisi.

- [ ] **Step 2: Jalankan tes dan pastikan merah tepat pada tes baru**

Run: `node --test tests/test_scan_gemini.test.ts tests/test_scan_rows.test.ts tests/test_scan_match.test.ts tests/test_scan_save_guard.test.ts`
Expected: tes lama PASS, tes baru FAIL.

- [ ] **Step 3: Implementasikan `gemini.ts`, `types.ts`, `rows.ts`, `match.ts`, `store.ts`, dan `save-guard.ts`**

- Di `match.ts`, pastikan `verifyScannedCode` mencari prefix 7 digit `kodeTerbaca.slice(0, 7)` lewat `db.search(kodeKom, 20)`, mencari kualitas ber-`buildKode` sama, lalu memeriksa kecocokan kata (>= 3 karakter) antara `jenis` dan `${row.nama} ${kual.nama_kual}`.

- [ ] **Step 4: Jalankan verifikasi**

Run: `npm run typecheck && npm test`
Expected: `typecheck` exit 0; seluruh `tests/*.test.ts` PASS.

- [ ] **Step 5: Stage berkas Task 3**

Run: `git add -- src/services/gemini/gemini.ts src/features/scan/domain/types.ts src/features/scan/domain/rows.ts src/features/scan/domain/match.ts src/features/scan/domain/save-guard.ts src/features/scan/data/store.ts tests/test_scan_gemini.test.ts tests/test_scan_rows.test.ts tests/test_scan_match.test.ts tests/test_scan_save_guard.test.ts`

---

### Task 4: UI `SaveScanSheet.tsx`, Detail `ResultTable.tsx`, Integrasi `ScanDialog.tsx` & `App.tsx`

**Files:**
- Create: `src/features/scan/ui/SaveScanSheet.tsx`
- Modify: `src/features/scan/ui/ResultTable.tsx`, `src/features/scan/ui/ScanDialog.tsx`, `src/features/scan/index.ts`, `src/app/App.tsx`, `tests/test_scan_view.test.ts`, `tests/browser/scan_scenario.mjs`

**Interfaces:**
- Consumes: `Sheet`, `SheetContent`, `SheetHeader`, `SheetTitle`, `SheetDescription`, `SheetFooter` (`@/components/ui/sheet`); `NativeSelect`, `NativeSelectOption` (`@/components/ui/native-select`); `Button` (`@/components/ui/button`); `Alert`, `AlertDescription` (`@/components/ui/alert`); `Badge` (`@/components/ui/badge`); `evaluateSaveGuard`, `detectBatchSource` (`../domain/save-guard`); `useLembar`, `toHrEntries`, `toBlRows` (`@/features/lembar`).
- Produces:
  - `SaveScanSheet` (`data-role="save-scan-sheet"`, `side="bottom"`, `overscroll-contain` pada isi scroll): `open`, `rows`, `detectedSource`, `saveContext`, `lastSelection`, `onSelectionChange`, `onSaved(keepOpenForNext: boolean)`, `onClose()`.
  - `ScanDialogProps` menambah `saveContext?: SaveScanContext` (opsional agar penggunaan mandiri tetap jalan).
  - `App.tsx` memasang jembatan lazy `ScanSaveBridge` ketika `scanOpen` pernah terbuka agar `LembarProvider` tidak aktif di layar awal Pencarian Kode.

**`data-role` baru di `SaveScanSheet` & `ScanDialog`:**
`scan-save-open`, `save-scan-sheet`, `save-periode`, `save-source-hr`, `save-source-bl`, `save-guard`, `save-ruta`, `save-hari-1`..`save-hari-7`, `save-bulan-1`, `save-bulan-2`, `save-mode-append`, `save-mode-replace`, `save-error`, `save-and-rescan`, `save-and-close`.

- [ ] **Step 1: Tambah tes komponen & skenario browser merah (`test_scan_view.test.ts` & `scan_scenario.mjs`)**

Di `tests/test_scan_view.test.ts`:
- Verifikasi keberadaan `SaveScanSheet.tsx` dan `save-guard.ts`, serta seluruh berkas `src/features/scan/` tetap bebas `innerHTML`, CDN, `space-x-*`/`space-y-*`, dan impor `@/features/lembar`.

Di `tests/browser/scan_scenario.mjs` (tambahkan cek `S18`–`S23` setelah `S17`, menggunakan mock Gemini HR dan BL):
- `S18` (Guard & HR simpan): Scan baris makanan valid (ALPUKAT/MENTEGA, kode `01...`) -> buka `scan-save-open` -> pilih `save-source-bl` -> `save-guard` tampil & `save-and-close` nonaktif; ganti ke `save-source-hr` -> tombol simpan aktif -> pilih `save-ruta` `02`, `save-hari-1` -> ketuk `save-and-rescan` -> `save-scan-sheet` tertutup, `scan-dialog` tetap terbuka, `scan-row` kosong.
- `S19` (Multi-lembar HR tambah vs timpa): Scan lembar ke-2 untuk HR -> buka `scan-save-open` -> `save-source-hr`, `RUTA 02`, `Hari 1` otomatis terpilih & menampilkan opsi `save-mode-append` dan `save-mode-replace`; simpan dengan `save-mode-append` -> verifikasi via IndexedDB/cadangan `window.__lembar` bahwa `lk.hari["1"]` berisi gabungan baris lembar 1 + lembar 2 setelah reload.
- `S20` (BL lengkap + verifikasi `kodeTerbaca` + multi-lembar BL): Mock balasan Gemini BL (`sumber: "bl"`, `tgl: "5"`, `kode: "0742001008"`, `jenis: "BCA"`, `jumlah: "1 BULAN"`, `harga: "15.000"`, `nilai: "15.000"`, `cara: "1"`, `pasar: "3"`) -> kode terisi otomatis meski `kualitas` kosong -> detail `(+)` memuat `detail-tgl` dan `detail-harga` -> buka `scan-save-open` -> `save-source-bl` otomatis terpilih -> pilih `RUTA 02`, `Bulan 1` -> `save-and-rescan` -> scan lembar BL ke-2 -> opsi `save-mode-append` tampil -> simpan dengan `save-and-close` -> verifikasi `bl["1-1"]` dan `bl["1-2"]` tersimpan di RUTA `2027-T...-02`.
- `S21` (Guard mismatch deteksi Gemini): Hasil scan terdeteksi `bl` tetapi user memilih `save-source-hr` -> `save-guard` menampilkan peringatan mismatch.
- `S22` (Target sentuh, sticky header/bar aksi, & layout 390 px, mode terang & gelap): Seluruh kontrol di `save-scan-sheet` (`save-source-hr`, `save-source-bl`, `save-ruta`, `save-hari-*`, `save-bulan-*`, `save-mode-*`, `save-and-rescan`, `save-and-close`) ber-`height >= 44 px`, bebas scroll horizontal di 390 px, dan kontras teks >= 4,5:1 pada terang dan gelap; header `ResultTable` pada 390 px tampil 1 baris ringkas serta header tabel dan bar aksi (`scan-save-open`, `scan-clear`) tetap sticky/terlihat saat `scan-dialog` digulir pada daftar >= 8 baris.
- `S23` (Lazy `LembarProvider` di layar awal): Reload `index.html` di Pencarian Kode tanpa membuka Scan -> tidak ada permintaan `/rules/blok-iv1.json`.

- [ ] **Step 2: Jalankan webcheck dan pastikan cek baru merah**

Run: `npm run build && node tools/webcheck.mjs run tests/browser/scan_scenario.mjs --root dist`
Expected: `S1`–`S17` PASS, `S18`–`S23` FAIL.

- [ ] **Step 3: Implementasikan `SaveScanSheet.tsx`, `ResultTable.tsx`, `ScanDialog.tsx`, `index.ts`, dan `App.tsx`**

- Di `SaveScanSheet.tsx`:
  - Gunakan `Sheet` (`side="bottom"`), `NativeSelect` (`w-full`), `Button` (`min-h-11`), `Alert` (`variant="destructive"` untuk `blockers`, `variant="warning"` untuk `warnings`), `Badge`, dan `overscroll-contain` di area gulir isi.
  - Grid `Hari 1–7` memakai `grid grid-cols-4 gap-2` agar nyaman di layar 390 px dengan tiap tombol `min-h-11`.
  - Tombol `Simpan & Scan Lagi` dan `Simpan & Selesai` menonaktifkan diri selama proses simpan (`saving`) agar ketukan ganda tidak menyimpan dua kali.
- Di `ResultTable.tsx`:
  - Perbaiki header tabel agar `sticky top-0 z-10 bg-background border-b border-border py-1.5` dengan dua mode responsif yang rapi: 1 baris ringkas di `< 768 px` (cocok 3 kolom: spacer, `Komoditas`, `Kode`) dan 7 kolom penuh di `md:` (`hidden md:grid` tidak tertimpa kelas `grid` dasar).
  - Tambahkan input `tgl`, `harga`, `kodeTerbaca` di `row-detail` dan meta singkat bila `tgl`/`harga` terisi.
- Di `ScanDialog.tsx`:
  - `readTable({ imageBase64, apiKey, spec: SCAN_DOC_SPEC })`.
  - Pada `matchRows`: panggil `verifyScannedCode` jika `row.kodeTerbaca` 10 digit, baru gabungkan dengan `findCandidates` dan `pickAuto`.
  - Bungkus tombol `Hapus semua` (`scan-clear`) dan `Simpan ke RUTA` (`data-role="scan-save-open"`) dalam bar `sticky bottom-0 z-10 bg-background border-t border-border pt-2 pb-1` (saat `rows.length > 0`), dan tambahkan fungsi `clearDraftAfterSave` yang membersihkan `rows`, `sheetIndex`, `lastImageRef`, serta `store.saveDraft([])`.
- Di `App.tsx`:
  - Buat komponen kecil `ScanSaveBridge` yang hanya dirender bila `lembarActive` bernilai `true` (diubah ke `true` saat `scanOpen` menjadi `true`), memanggil `useLembar()`, dan meneruskan `saveContext` stabil ke `ScanDialog`.

- [ ] **Step 4: Verifikasi penuh semua pengujian**

Run:
1. `npm run typecheck`
2. `npm test`
3. `npm run build`
4. `node tools/webcheck.mjs run tests/browser/scan_scenario.mjs --root dist`
5. `node tools/webcheck.mjs run tests/browser/shell_scenario.mjs --root dist`
6. `node tools/webcheck.mjs run tests/browser/search_scenario.mjs --root dist`
7. `node tools/webcheck.mjs run tests/browser/lembar_scenario.mjs --root dist`
8. `node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs --root dist`

Expected: seluruh test dan skenario webcheck PASS (`fail=0`, exit code `0`), bebas galat konsol/HTTP tak terduga.

- [ ] **Step 5: Stage seluruh berkas Task 4**

Run: `git add -- src/features/scan/ui/SaveScanSheet.tsx src/features/scan/ui/ResultTable.tsx src/features/scan/ui/ScanDialog.tsx src/features/scan/index.ts src/app/App.tsx tests/test_scan_view.test.ts tests/browser/scan_scenario.mjs`

---

## Uji Manual User (tidak bisa headless)

- Memotret tabel Dokumen HR dan Dokumen BL fisik dengan kamera HP dan API key Gemini asli untuk memverifikasi akurasi `SCAN_DOC_SPEC` (deteksi `sumber`, `tgl`, `kode`, `harga`, dan pengabaian kolom `Keterangan`) serta kenyamanan ketuk satu tangan di layar ponsel.

---

## Self-Review

- **Spec coverage:**
  - Alur 1 -> 2 (scan -> koreksi/pilih kode -> `SaveScanSheet` HR/BL) tercakup di Task 3 & Task 4.
  - Deteksi otomatis + guard sumber HR (`011–015, 101`) & BL (`02–09, 11, 12`, larangan `01`/`10`) + guard `cara`/isian wajib tercakup di Task 3 (`save-guard.ts`) & Task 4 (`SaveScanSheet.tsx`).
  - Baca periode aktif (`triwulan`, `2027`), pilih/auto-buat RUTA `01`–`10`, Hari `1`–`7` (HR), Bulan `1`–`2` (BL), mode `Tambah sebagai lembar lanjutan` vs `Timpa data sebelumnya`, serta `Simpan & Scan Lagi` tercakup di Task 1, Task 2, dan Task 4.
  - Simpan bertingkat (`RtDoc.lk` + `RtDoc.bl`, `versi: 2`, deteksi bentrok) tercakup di Task 1 & Task 2.
  - Pemisahan fitur (`scan` tidak mengimpor `lembar`, jembatan lewat `App.tsx`, `LembarProvider` tetap lazy di layar awal) tercakup di Task 4.
- **Type consistency:** `SaveScanPayload`, `SaveScanResult`, `Hari`, `BulanBl`, `HrEntry`, `BlRow`, `ScanRow`, `SaveScanContext`, dan seluruh `data-role` konsisten di seluruh Task 1–4.
- **Review Focus coverage:** Semua 5 poin Review Focus memiliki tes eksplisit di task pemiliknya (`test_lembar_store.test.ts`, `test_lembar_save_scan.test.ts`, `test_scan_save_guard.test.ts`, `test_scan_match.test.ts`, `scan_scenario.mjs` `S18`–`S23`).
- **Proportion:** Plan fokus pada tanda tangan, perilaku, `data-role`, dan assertion tes tanpa menyalin badan implementasi penuh.
