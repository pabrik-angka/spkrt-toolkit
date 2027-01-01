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
6. Kode hasil baca Gemini tidak boleh menjadi kode terpilih tanpa verifikasi DB (diuji di Task 3).
7. Harga `15.000,00` tidak boleh menjadi `1500000` (diuji di Task 1).
8. Menambah lembar HR melewati 200 baris harus ditolak, bukan dipotong diam-diam (diuji di Task 2).

---

### Task 1: Pengubah baris scan ke model HR/BL dan operasi lembar BL (T-085)

**Prasyarat:** T-096 done.

**Sudah ada di `main`, jangan dibuat ulang:** `hr-model.ts` (`splitJumlah`, `parseRupiah`, `normalizeSatuan`, `createEmptyLk`, `normalizeLk`), `bl-model.ts` (`parseInteger`, `parseJumlah`, `parseKode`, `normalizeSatuan`, `normalizeBlRow`, `normalizeBlData`, `setBlLembar`, `removeBlLembar`), tipe `LkData`/`BlData`, dan `rt-store.ts` (`lk`, `bl`, ekspor versi 2, bentrok) dari T-041 dan T-081.

**Files:**
- Modify: `src/features/lembar/domain/hr-model.ts`, `src/features/lembar/domain/bl-model.ts`, `tests/test_lk_model.test.ts`, `tests/test_lembar_bl_model.test.ts`

**Interfaces (Produces):**
- `hr-model.ts`: `MAX_ENTRI_HARI = 200` (mengekspor batas yang sudah dipakai `normalizeLk`) dan `toHrEntries(rows: readonly { kode?: string | null; masterNama?: string; masterKual?: string; jenis?: string; kualitas?: string; jumlah?: string; nilai?: string; cara?: string; pasar?: string }[]): HrEntry[]`
- `bl-model.ts`:
  - `nextBlLembarNumber(bl: BlData, bulan: BulanBl): number` (nomor terbesar bulan itu + 1; kosong = 1)
  - `replaceBlBulan(rt: RtDoc, bulan: BulanBl, rows: BlRow[], now?: () => Date): RtDoc` (hapus semua lembar bulan itu beserta kunci `dicek`-nya lewat `removeBlLembar`, lalu `setBlLembar` nomor 1)
  - `toBlRows(rows: readonly { tgl?: string; no?: string; kode?: string | null; jenis?: string; kualitas?: string; jumlah?: string; harga?: string; nilai?: string; cara?: string; pasar?: string }[]): BlRow[]`

**Aturan pemetaan:**
- `toHrEntries`: `nama` = `masterNama || jenis`, `namaKual` = `masterKual || kualitas`; `jumlah`/`satuan` dari `splitJumlah`; `nilai` dari `parseRupiah`; `cara` hanya 1-2, `pasar` hanya 1-5, selain itu `null`.
- `toBlRows`: `nama` = `jenis` + `kualitas` (maks 120). Kolom `jumlah` dipisah dengan `splitJumlah`; teks terisi yang jumlahnya tak pasti menjadi `"?"`, teks kosong `null`; `satuan` lewat `normalizeSatuan` milik BL (huruf besar; sinonim HR ikut berlaku, mis. "gram" menjadi "G").
- `toBlRows`: `harga` dan `nilai` memakai `parseRupiah`, BUKAN `parseInteger` (kosong `null`, tak terbaca `"?"`). `tgl`, `no`, `cara`, `pasar` memakai `parseInteger`.
- Kedua fungsi membuang baris yang seluruh isinya kosong dan membatasi 200 baris.
- `setBlCell` (edit manual) memakai cara baca yang sama untuk `harga` dan `nilai`: kosong `null`, selain itu `parseRupiah`, gagal `"?"`. Satu pembantu dipakai bersama `toBlRows`. Nilai bukan teks tetap diteruskan seperti sekarang.

- [ ] **Step 1: Tambah tes merah**

`test_lk_model.test.ts`: aturan `toHrEntries` di atas, termasuk `jumlah: "2 x 500 gr"` menjadi `jumlah: null`.

`test_lembar_bl_model.test.ts`:
- `toBlRows`: `jumlah: "1 BULAN"` menjadi `jumlah: 1, satuan: "BULAN"`; `"2 x 500 gr"` menjadi `jumlah: "?"`; `""` menjadi `null`.
- `toBlRows`: `harga: "15.000,00"` dan `"Rp 15.000,-"` menjadi `15000`; `"1.000,500"` menjadi `"?"`.
- `nextBlLembarNumber`: `"1-1"` dan `"1-3"` memberi `4`; bulan 2 kosong memberi `1`.
- `replaceBlBulan`: menghapus `"1-1"`, `"1-2"` dan kunci `dicek`-nya; `"2-1"`, `art`, `lk` tidak berubah.
- `setBlCell` kolom `harga` dan `nilai`: `"15.000,00"` menjadi `15000`; `"1.000,500"` menjadi `"?"`; `""` menjadi `null`. Tes lama tetap lulus tanpa diubah.

- [ ] **Step 2: Jalankan dan pastikan merah**

Run: `node --test tests/test_lk_model.test.ts tests/test_lembar_bl_model.test.ts`
Expected: tes lama PASS, tes baru FAIL karena fungsi belum diekspor.

- [ ] **Step 3: Implementasikan fungsi di atas**

- [ ] **Step 4: Verifikasi**

Run: `npm run typecheck && npm test`
Expected: exit 0, semua PASS.

- [ ] **Step 5: Stage**

Run: `git add -- src/features/lembar/domain/hr-model.ts src/features/lembar/domain/bl-model.ts tests/test_lk_model.test.ts tests/test_lembar_bl_model.test.ts`

---

### Task 2: `LembarProvider.saveScanToRt`, ringkasan bentrok, dan ekspor fitur (T-086)

**Sudah ada di `main`:** `sameContent` di `rt-store.ts` dan perbandingan `acknowledge` di `LembarProvider.tsx` sudah mencakup `lk` dan `bl`; `RtConflict.tsx` sudah menyebut jumlah hari HR terisi.

**Files:**
- Create: `src/features/lembar/domain/scan-apply.ts`, `tests/test_lembar_save_scan.test.ts`
- Modify: `src/features/lembar/domain/types.ts`, `src/features/lembar/ui/LembarProvider.tsx`, `src/features/lembar/ui/RtConflict.tsx`, `src/features/lembar/index.ts`

**Interfaces:**
- Consumes: `MAX_ENTRI_HARI`, `toHrEntries`, `toBlRows`, `nextBlLembarNumber`, `replaceBlBulan` (Task 1); `setBlLembar`, `createRt`, `formatNomorRuta`, `TAHUN`.
- Produces:
  - `types.ts`: `SaveScanPayload = { nomorRt: number; source: "hr"; hari: Hari; mode: "append" | "replace"; entries: HrEntry[] } | { nomorRt: number; source: "bl"; bulan: BulanBl; mode: "append" | "replace"; rows: BlRow[] }`; `SaveScanResult = { ok: true; id: string } | { ok: false; reason: string }`
  - `scan-apply.ts`: `applyScanPayload(rt: RtDoc, payload: SaveScanPayload, now?: () => Date): RtDoc`. HR `append` yang membuat satu hari melebihi `MAX_ENTRI_HARI` melempar `RangeError` (tanpa ini `normalizeLk` memotong baris diam-diam saat dimuat ulang).
  - `LembarApi.saveScanToRt(payload: SaveScanPayload): Promise<SaveScanResult>`
  - `index.ts` mengekspor `toHrEntries`, `toBlRows`, dan tipe `SaveScanPayload`, `SaveScanResult`, `Hari`, `BulanBl`.

- [ ] **Step 1: Tulis tes merah `tests/test_lembar_save_scan.test.ts`**

- HR `append` menambah ke `lk.hari[2]`; `replace` mengganti `lk.hari[2]` tanpa mengubah `lk.hari[1]`.
- HR `append` 150 + 60 baris melempar `RangeError` dan `rt` asal tidak berubah.
- BL `append` menulis `"1-2"` bila `"1-1"` ada; `replace` menyisakan `"1-1"` baru dan membiarkan `"2-1"`.
- BL `append` bila `"1-999"` sudah ada melempar `RangeError` dan `rt` asal tidak berubah (`D-110`).
- `entries` atau `rows` kosong melempar `RangeError` pada `append` maupun `replace`, sehingga data lama tidak terhapus (`D-110`).

`LembarApi` diambil lewat `useLembar()`, yang menyalin field satu per satu: `saveScanToRt` harus ditambahkan juga di sana. Triwulan aktif dibaca sebelum `await` pertama. `RangeError` menjadi `{ ok: false, reason }` dengan pesan galatnya.

- [ ] **Step 2: Jalankan dan pastikan merah**

Run: `node --test tests/test_lembar_save_scan.test.ts`
Expected: FAIL karena `scan-apply.ts` belum ada.

- [ ] **Step 3: Implementasikan**

`saveScanToRt`: tunggu `gate.promise` dan `refreshPromiseRef.current`. Tolak dengan alasan bila sedang impor, `nomorRt` di luar 1-10, atau `isBlocked(id)`. Cari RT triwulan aktif; bila tidak ada, buat dengan `createRt` dan masukkan ke `rtMapRef` (`saveRtWith` mensyaratkannya). Panggil `saveRtWith(applyScanPayload(...))`. Bila gagal (hasil `false` atau `RangeError`), RT yang baru dibuat harus dihapus lagi dari `rtMapRef` agar tidak tersisa RUTA kosong di layar.

`RtConflict.tsx`: tambahkan jumlah lembar BL ke `summary(rt)`; teks hari HR tetap.

- [ ] **Step 4: Verifikasi**

Run: `npm run typecheck && npm test && npm run build && node tools/webcheck.mjs run tests/browser/lembar_scenario.mjs --root dist`
Expected: exit 0, semua PASS.

- [ ] **Step 5: Stage**

Run: `git add -- src/features/lembar/domain/scan-apply.ts src/features/lembar/domain/types.ts src/features/lembar/ui/LembarProvider.tsx src/features/lembar/ui/RtConflict.tsx src/features/lembar/index.ts tests/test_lembar_save_scan.test.ts`

---

### Task 3: `SCAN_DOC_SPEC`, Perluasan `ScanRow`, Verifikasi `kodeTerbaca`, dan Modul Murni `save-guard.ts`

**Files:**
- Create: `src/features/scan/domain/save-guard.ts`, `tests/test_scan_save_guard.test.ts`, `src/lib/kelompok.ts`, `src/lib/angka.ts`
- Modify: `src/services/gemini/gemini.ts`, `src/features/scan/domain/types.ts`, `src/features/scan/domain/rows.ts`, `src/features/scan/domain/match.ts`, `src/features/scan/data/store.ts`, `src/features/scan/ui/ResultTable.tsx`, `src/features/lembar/domain/hr-model.ts`, `src/features/lembar/domain/bl-model.ts`, `tests/test_scan_gemini.test.ts`, `tests/test_scan_rows.test.ts`, `tests/test_scan_match.test.ts`, `src/app/App.tsx`

**Interfaces:**
- Consumes: `FIELDS`, `type TableSpec` (`gemini.ts`); `buildKode`, `formatCommodityCard` (`lib/kode.ts`, `lib/format.ts`).
- Produces:
  - `lib/angka.ts` (`D-112`): `normalizeSatuan`, `teksSatuan`, `RIBUAN`, `parseAngka`, `splitJumlah`, `parseRupiah` beserta konstanta pendukungnya, dipindah apa adanya dari `hr-model.ts` (tanpa perubahan perilaku). `hr-model.ts` mengimpornya dan tetap mengekspor ulang `splitJumlah`, `parseRupiah`, `normalizeSatuan`. `bl-model.ts` mengimpor `parseAngka`, `parseRupiah`, `RIBUAN`, `splitJumlah` dari `lib/angka.ts`. Semua impor relatif berakhiran `.ts`.
  - `gemini.ts`: `SCAN_DOC_FIELDS = Object.freeze(["sumber", "tgl", "no", "kode", "jenis", "kualitas", "jumlah", "harga", "nilai", "cara", "pasar"])`, `SCAN_DOC_SPEC: Readonly<TableSpec>`.
  - `scan/domain/types.ts`: `ScanSource = "hr" | "bl"`; `TextField` yang sudah ada diperluas dengan `"tgl" | "harga" | "kodeTerbaca"` (nama tipe tetap); `CodeChoice` menambah `nama?: string; namaKual?: string`; `ScanRow` menambah `masterNama: string; masterKual: string; detectedSource: ScanSource | null`.
    - `SaveTargetRtSummary = { nomorRt: number; blocked: boolean; hariRows: Partial<Record<number, number>>; bulanLembar: Partial<Record<number, number>> }`
    - `SaveScanInput = { nomorRt: number; source: ScanSource; hari?: number; bulan?: number; mode: "append" | "replace"; rows: ScanRow[] }`
    - `SaveScanContext = { triwulan: number; rts: SaveTargetRtSummary[]; save(input: SaveScanInput): Promise<{ ok: true } | { ok: false; reason: string }> }`
  - `rows.ts`: `SCAN_TEXT_FIELDS` (7 kolom lama + `tgl`, `harga`, `kodeTerbaca`) menggantikan `FIELDS` di `createRow`, `normalizeRow`, `editField`.
  - `createRow`: kolom Gemini `kode` masuk ke `kodeTerbaca`, TIDAK PERNAH ke `row.kode` (itu kode terpilih); `sumber` masuk ke `detectedSource` (hanya `"hr"`/`"bl"`, selain itu `null`).
  - `chooseCode` menyalin `choice.nama`/`namaKual` ke `masterNama`/`masterKual` (kosong bila tidak ada).
  - `needsAttention`: baris `detectedSource === "bl"` tidak mewajibkan `kualitas` (formulir BL tidak punya kolom itu).
  - `ResultTable.tsx`: di task ini hanya menambah tiga label di `LABELS` agar typecheck lulus.
  - `lib/kelompok.ts`: `KELOMPOK_LK`, dipindah apa adanya dari `App.tsx` (pasangan kode dan label). `App.tsx` dan `save-guard.ts` mengimpornya; `save-guard.ts` lewat impor relatif berakhiran `.ts`.
  - `scan/domain/match.ts`: `verifyScannedCode(db: MatchDb, kodeTerbaca: string, jenis: string): Promise<{ auto: Candidate | null; extra: Candidate[] }>`
  - `scan/domain/save-guard.ts`:
    - `detectBatchSource(rows: readonly Pick<ScanRow, "detectedSource" | "tgl" | "harga" | "kodeTerbaca">[]): ScanSource | null`
    - `isHrGroupCode(kode: string): boolean` (`011`–`015`, `101`), membaca `KELOMPOK_LK`
    - `isBlGroupCode(kode: string): boolean` (`02`–`09`, `11`, `12`)
    - `evaluateSaveGuard(input: { rows: readonly ScanRow[]; source: ScanSource | null; detectedSource: ScanSource | null; targetBlocked: boolean; nomorRt: number }): { blockers: string[]; warnings: string[]; canSave: boolean }`. Teks blocker dan warning mengikuti spec butir 5.3.

**Aturan `save-guard.ts`:**
- `detectBatchSource`: ada label `"hr"` dan `"bl"` sekaligus -> `null`; semua baris berlabel sama -> label itu; tidak ada label sama sekali tetapi ada `tgl`, `harga`, atau `kodeTerbaca` terisi -> `"bl"`; selain itu (termasuk label hanya sebagian) -> `null`.
- Peringatan HR: `jenis` kosong, `splitJumlah` memberi `jumlah` null atau `satuan` kosong, `parseRupiah(nilai)` null, atau `cara` bukan `1`/`2`.
- Peringatan BL: `tgl` bukan bilangan bulat 1-31, `parseRupiah(harga)` null, atau `cara` bukan `1`-`6`.
- `splitJumlah` dan `parseRupiah` diimpor dari `lib/angka.ts`; `save-guard.ts` tidak mengimpor fitur `lembar`.

- [ ] **Step 1: Tulis tes unit merah**

- `tests/test_scan_gemini.test.ts`: `SCAN_DOC_SPEC` beku, `fields` berisi 11 kolom termasuk `sumber`, `tgl`, `kode`, `harga`; prompt menyebut pengabaian kolom `Keterangan` dan pembedaan HR vs BL; `KOMODITAS_SNAPSHOT` tetap identik.
- `tests/test_scan_rows.test.ts`: `createRow` & `normalizeRow` menjaga `tgl`, `harga`, `kodeTerbaca`, `masterNama`, `masterKual`, `detectedSource`; `chooseCode` menyimpan `nama` & `namaKual` ke `masterNama`/`masterKual`; `editField` untuk `"tgl"`, `"harga"`, `"kodeTerbaca"` tidak membatalkan `kode`, sedangkan `"jenis"`/`"kualitas"` membatalkan `kode` dan `masterNama`/`masterKual`; `saveDraft`/`loadDraft` mempertahankan kolom baru tanpa merusak tes lama.
  - `createRow({ kode: "0742001008", sumber: "bl" })` memberi `kodeTerbaca: "0742001008"`, `kode: null`, `detectedSource: "bl"`.
  - Baris BL berkode dengan `kualitas: ""` dan kolom wajib lain terisi: `needsAttention` = `false`; baris HR yang sama: `true`.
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

- [ ] **Step 3: Pindahkan parser ke `lib/angka.ts`, lalu implementasikan `gemini.ts`, `types.ts`, `rows.ts`, `match.ts`, `store.ts`, dan `save-guard.ts`**

Sesudah pemindahan, `node --test tests/test_lk_model.test.ts tests/test_lembar_bl_model.test.ts` harus tetap PASS tanpa mengubah tesnya.

- Di `match.ts`, pastikan `verifyScannedCode` mencari prefix 7 digit `kodeTerbaca.slice(0, 7)` lewat `db.search(kodeKom, 20)`, mencari kualitas ber-`buildKode` sama, lalu memeriksa kecocokan kata (>= 3 karakter) antara `jenis` dan `${row.nama} ${kual.nama_kual}`.

- [ ] **Step 4: Jalankan verifikasi**

Run: `npm run typecheck && npm test`
Expected: `typecheck` exit 0; seluruh `tests/*.test.ts` PASS.

- [ ] **Step 5: Stage berkas Task 3**

Run: `git add -- src/lib/angka.ts src/lib/kelompok.ts src/app/App.tsx src/services/gemini/gemini.ts src/features/lembar/domain/hr-model.ts src/features/lembar/domain/bl-model.ts src/features/scan/domain/types.ts src/features/scan/domain/rows.ts src/features/scan/domain/match.ts src/features/scan/domain/save-guard.ts src/features/scan/data/store.ts src/features/scan/ui/ResultTable.tsx tests/test_scan_gemini.test.ts tests/test_scan_rows.test.ts tests/test_scan_match.test.ts tests/test_scan_save_guard.test.ts`

---

### Task 4: UI `SaveScanSheet.tsx`, Detail `ResultTable.tsx`, Integrasi `ScanDialog.tsx` & `App.tsx`

**Files:**
- Create: `src/features/scan/ui/SaveScanSheet.tsx`, `src/app/ScanSaveBridge.tsx`
- Modify: `src/features/scan/ui/ResultTable.tsx`, `src/features/scan/ui/ScanDialog.tsx`, `src/features/scan/index.ts`, `src/app/App.tsx`, `tests/test_scan_view.test.ts`, `tests/browser/scan_scenario.mjs`, `src/features/scan/domain/save-guard.ts`, `tests/test_scan_save_guard.test.ts`, `src/features/scan/domain/rows.ts`, `tests/test_scan_rows.test.ts`

**Baris kosong (D-114, D-115):**
- Baris kosong = tanpa kode terpilih dan semua kolom teks selain `no` kosong.
- `save-guard.ts` mengekspor satu penyaring baris non-kosong, dipakai `detectBatchSource`, `evaluateSaveGuard` (semua pemeriksaan dan hitungan), jumlah baris di header `SaveScanSheet`, dan baris yang dikirim ke `save`. `toHrEntries`/`toBlRows` tidak diubah.
- Baris kosong tetap tampil di tabel dan draf. Bila ada baris kosong yang berisi `no`, `warnings` memuat `{n} baris hanya berisi nomor urut dan tidak ikut disimpan.`.
- Tes merah di Step 1: satu baris valid + satu baris kosong -> `canSave: true` tanpa blocker kode; hanya baris kosong -> blocker `Tidak ada baris untuk disimpan.`; satu baris valid + satu baris hanya `no` -> `canSave: true` dengan peringatan di atas.

**Tambah baris (D-115):**
- Tombol `Tambah baris` (`data-role="scan-row-add"`, `min-h-11`) di bawah tabel saat `rows.length > 0`; nonaktif pada 200 baris.
- Baris baru ditaruh di akhir, detailnya langsung terbuka, disimpan ke draf, dan kodenya dipilih lewat `Pilih kode` seperti baris lain.
- `detectedSource` baris baru = label bersama seluruh baris non-kosong; bila tidak seragam atau tanpa label: `null`. Fungsi pembuatnya ada di `rows.ts`.
- Tes merah di Step 1: tes unit pewarisan label di `test_scan_rows.test.ts`; cek `S24` di `scan_scenario.mjs`: tambah baris, isi jenis dan pilih kode, sumber tetap terdeteksi, baris ikut tersimpan. `S24` ikut dalam Expected Step 2 dan Step 4.
- Step 5 ikut men-stage `src/features/scan/domain/save-guard.ts`, `src/features/scan/domain/rows.ts`, `tests/test_scan_save_guard.test.ts`, dan `tests/test_scan_rows.test.ts`.

**Interfaces:**
- Consumes: `Sheet`, `SheetContent`, `SheetHeader`, `SheetTitle`, `SheetDescription`, `SheetFooter` (`@/components/ui/sheet`); `NativeSelect`, `NativeSelectOption` (`@/components/ui/native-select`); `Button` (`@/components/ui/button`); `Alert`, `AlertDescription` (`@/components/ui/alert`); `Badge` (`@/components/ui/badge`); `evaluateSaveGuard`, `detectBatchSource` (`../domain/save-guard`); tipe `SaveScanContext`, `SaveScanInput` (`../domain/types`). `SaveScanSheet` TIDAK mengimpor `@/features/lembar`; `useLembar`, `toHrEntries`, `toBlRows` hanya dipakai di `src/app/ScanSaveBridge.tsx`.
- Produces:
  - `SaveScanSheet` (`data-role="save-scan-sheet"`, `side="bottom"`, `overscroll-contain` pada isi scroll): `open`, `rows`, `detectedSource`, `saveContext`, `lastSelection`, `onSelectionChange`, `onSaved(keepOpenForNext: boolean)`, `onClose()`.
  - `ScanDialogProps` menambah `saveContext?: SaveScanContext` (opsional agar penggunaan mandiri tetap jalan).
  - `src/app/ScanSaveBridge.tsx` (tanpa tampilan) memanggil `useLembar()` lalu mengirim `SaveScanContext` ke atas lewat callback. `App.tsx` hanya memasangnya setelah `scanOpen` pernah terbuka dan meneruskan konteks ke `ScanDialog`. `ScanDialog` tidak dibungkus olehnya, agar tidak di-mount ulang dan kehilangan state.
  - `features/scan/index.ts` mengekspor tipe `SaveScanContext` dan `SaveScanInput` (`app` hanya boleh mengimpor fitur lewat index).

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
- Di `ScanSaveBridge.tsx` dan `App.tsx`:
  - `ScanSaveBridge`: `save(input)` menunggu `lembar.ready`, mengubah `input.rows` dengan `toHrEntries`/`toBlRows` menjadi `SaveScanPayload`, lalu memanggil `saveScanToRt`. `blocked` diisi dari `isBlocked(rt.id)`. Bila opsi tambah/timpa tidak tampil, `SaveScanSheet` mengirim `mode: "append"`. Saat hasil `ok: false`, baris dan draf scan dipertahankan dan `reason` tampil di `save-error`.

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

Run: `git add -- src/app/ScanSaveBridge.tsx src/features/scan/ui/SaveScanSheet.tsx src/features/scan/ui/ResultTable.tsx src/features/scan/ui/ScanDialog.tsx src/features/scan/index.ts src/app/App.tsx tests/test_scan_view.test.ts tests/browser/scan_scenario.mjs`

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
- **Review Focus coverage:** Semua 8 poin Review Focus memiliki tes di task pemiliknya (poin 1 sudah tercakup T-081; lainnya a.l. `test_lembar_bl_model.test.ts`, `test_scan_rows.test.ts`, `test_lembar_store.test.ts`, `test_lembar_save_scan.test.ts`, `test_scan_save_guard.test.ts`, `test_scan_match.test.ts`, `scan_scenario.mjs` `S18`–`S23`).
- **Proportion:** Plan fokus pada tanda tangan, perilaku, `data-role`, dan assertion tes tanpa menyalin badan implementasi penuh.
