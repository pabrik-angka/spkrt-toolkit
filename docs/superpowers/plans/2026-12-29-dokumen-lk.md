# Dokumen LK dari Scan HR Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans atau superpowers:subagent-driven-development, task demi task. Kerjakan sesudah plan `2026-12-29-navigasi-dashboard-bantuan.md`.

**Goal:** Scan HR hari 1–7 per RUTA dan tampilkan Lembar Kerja sesuai spec bagian 5–6.

**Architecture:** Yang disimpan hanya entri HR per hari; semua kolom LK dihitung ulang oleh fungsi murni. Scan memakai `readTable` + `KOMODITAS_SPEC` dan pencocokan kode fitur scan.

**Tech Stack:** React 19, Gemini (`src/services/gemini`), SQLite worker, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-29-navigasi-dashboard-lk-design.md`

## Global Constraints

- [17]–[23] hanya cara 1; [24] cara 1 dan 2; [16] = [13] × [15]; [17]–[24] dari HR [5], tanpa pengali.
- Hanya potongan tabel yang dikirim ke Gemini; tanpa nama orang atau alamat tersimpan.
- Kelompok: `011`, `012`, `013`, `014`, `015`, `101`.
- Coder tidak commit; tiap task: `npm run typecheck`, `npm test`, `npm run build`, dan webcheck untuk UI.

## Review Focus

1. Bentrok cadangan yang hanya berbeda di `lk` harus terdeteksi (jika tidak, data hilang diam-diam).
2. `1.500` dibaca 1500; `1,5` dan `1.5` dibaca 1,5.
3. Desimal dijumlah: 0,1 + 0,2 tampil `0,3`.
4. Satuan campur (`kg` dan `ons`) tidak pernah dijumlah.
5. Pindah RUTA atau menu saat hasil scan belum disimpan: dialog buang draf.

---

### Task 1: Model HR, pembacaan angka, penyimpanan versi 2

**Files:**
- Create: `src/features/lembar/domain/hr-model.ts`
- Modify: `src/features/lembar/domain/types.ts`, `src/features/lembar/data/rt-store.ts`
- Test: `tests/test_lk_model.test.ts`, `tests/test_lembar_store.test.ts`, `tests/test_lembar_transfer.test.ts`

**Interfaces (Produces):**
```ts
export type HrEntry = { kode: string | null; nama: string; namaKual: string; jumlah: number | null; satuan: string;
  nilai: number | null; cara: 1 | 2 | null; pasar: 1 | 2 | 3 | 4 | 5 | null }
export type Hari = 1 | 2 | 3 | 4 | 5 | 6 | 7
export type LkData = { hari: Partial<Record<Hari, HrEntry[]>>; konversi: Record<string, number>; pasar: Record<string, number> }
export function splitJumlah(text: string): { jumlah: number | null; satuan: string }
export function parseRupiah(text: string): number | null
export function normalizeSatuan(text: string): string
export function normalizeLk(raw: unknown): LkData
// RtDoc.lk: LkData
```

- [ ] **Step 1: Test**

```ts
assert.deepEqual(splitJumlah("2 kg"), { jumlah: 2, satuan: "kg" })
assert.deepEqual(splitJumlah("2,5 Kg."), { jumlah: 2.5, satuan: "kg" })
assert.deepEqual(splitJumlah("1/2 kg"), { jumlah: 0.5, satuan: "kg" })
assert.deepEqual(splitJumlah("1.500 gr"), { jumlah: 1500, satuan: "g" })
assert.deepEqual(splitJumlah("secukupnya"), { jumlah: null, satuan: "secukupnya" })
assert.equal(parseRupiah("Rp 15.000,-"), 15000)
assert.equal(parseRupiah("?"), null)
assert.equal(normalizeSatuan("Kilogram"), "kg")
```
Juga: `normalizeRt` dokumen tanpa `lk` memberi `lk` kosong; cadangan `versi: 1` masih diimpor; ekspor `versi: 2` pulang-pergi tanpa kehilangan `lk`; dua salinan yang hanya beda `lk` tercatat bentrok.

- [ ] **Step 2:** `npm test` — gagal.
- [ ] **Step 3:** Implementasi. Sinonim hanya `kilogram→kg`, `gram/gr→g`, `liter/ltr→l`. `sameContent` membandingkan `art`, `dicek`, `lk`. Kotak bentrok menyebut jumlah hari HR terisi.
- [ ] **Step 4:** `npm test` lulus.

### Task 2: Perhitungan LK dan temuan

**Files:**
- Create: `src/features/lembar/domain/lk.ts`
- Test: `tests/test_lk.test.ts`

**Interfaces:**
- Consumes: `LkData`, `HrEntry`, `Finding`
- Produces:
```ts
export type LkRow = { kode: string; nama: string; namaKual: string; cara: 1 | 2; pasar: number | null;
  harian: (number | null)[]; jumlah: number | null; satuan: string; satuanCampur: boolean;
  konversi: number | null; jumlahStandar: number | null;
  nilaiHarian: (number | null)[] | null; nilaiTotal: number | null }
export function buildLk(lk: LkData): LkRow[]        // urut kode lalu cara; harian panjang 7
export function lkFindings(lk: LkData): Finding[]   // key diawali "LK:"
export const KELOMPOK_LK: readonly { prefix: string; kode: string; nama: string }[]
```

- [ ] **Step 1: Test** (A = `"0111001001"`)

```ts
// hari1: A cara1 2kg 30000 ; hari1: A cara1 1kg 15000 ; hari3: A cara1 0,5kg 8000 ; hari2: A cara2 1kg 14000
const [beli, lain] = buildLk(data)
assert.deepEqual(beli.harian, [3, null, 0.5, null, null, null, null])
assert.equal(beli.jumlah, 3.5)
assert.deepEqual(beli.nilaiHarian, [45000, null, 8000, null, null, null, null])
assert.equal(beli.nilaiTotal, 53000)
assert.deepEqual(lain.harian, [null, 1, null, null, null, null, null])
assert.equal(lain.nilaiHarian, null)
assert.equal(lain.nilaiTotal, 14000)
// konversi { "0111001001|kg": 1 } -> beli.jumlahStandar === 3.5
```
Kasus lain: satuan `kg` + `ons` → `satuanCampur`, `harian` semua null, `jumlah` dan `jumlahStandar` null, `nilaiTotal` tetap; satu `jumlah: null` → `jumlah` null; satu `nilai: null` → `nilaiTotal` null; konversi kosong → temuan `warning`; kode null, cara null, kode `0211001001`, satuan campur → `error`; entri tanpa kode atau cara tidak masuk baris; pasar = kuantitas terbesar, seri memilih kode terkecil, override `lk.pasar["<kode>|<cara>"]` menang.

- [ ] **Step 2:** `npm test` — gagal.
- [ ] **Step 3:** Implementasi; bulatkan penjumlahan dan perkalian ke 3 desimal.
- [ ] **Step 4:** `npm test` lulus.

### Task 3: Scan HR per hari

**Files:**
- Create: `src/features/lembar/domain/hr-reader.ts`, `src/features/lembar/ui/HrScan.tsx`, `src/features/lembar/ui/HrTable.tsx`
- Modify: `src/features/scan/index.ts` (ekspor yang dipakai ulang)
- Test: `tests/test_lk_scan.test.ts`

**Interfaces:**
- Consumes: `ScanRow`, `findCandidates`, `pickAuto`, `useLembar().saveRt`, `setDraftGuard`
- Produces: `toHrEntries(rows: ScanRow[]): HrEntry[]`; `<HrScan nomor={number} hari={Hari} />`

- [ ] **Step 1:** Test: `"2 kg"/"15.000"/"1"/"4"` menjadi `jumlah 2, satuan "kg", nilai 15000, cara 1, pasar 4`; cara `"3"` dan pasar `"9"` menjadi null; baris kosong dibuang; scan hari terisi meminta konfirmasi "Ganti isi hari N?" dan batal tidak mengubah data.
- [ ] **Step 2:** `npm test` — gagal.
- [ ] **Step 3:** Implementasi mengikuti alur `ArtScan` (kunci API, offline, draf, konfirmasi simpan). Instruksi crop: "Potong hanya tabel, tanpa nama dan alamat." Semua kolom bisa dikoreksi; baris bisa ditambah dan dihapus manual (tetap berfungsi offline). Saat disimpan, salin konversi yang dikenal dari RUTA lain untuk kunci yang sama.
- [ ] **Step 4:** `npm test` dan webcheck lulus dengan balasan Gemini tiruan; laporkan "butuh uji manual user" hanya untuk kamera.

### Task 4: Halaman Dokumen LK dan Ringkasan

**Files:**
- Create: `src/features/lembar/ui/DokumenLk.tsx`
- Modify: `src/features/lembar/ui/LembarProvider.tsx` (`findings` memuat `lkFindings`), `src/features/dashboard/domain/stats.ts` (`didata` juga menghitung entri HR), `src/app/App.tsx`
- Test: `tests/test_lembar_view.test.ts`, `tests/test_dashboard.test.ts`, `tests/browser/lembar_scenario.mjs`

**Interfaces (Consumes):** `buildLk`, `lkFindings`, `KELOMPOK_LK`, `<HrScan>`, `<HrTable>`

**Wajib dipertahankan (D-091, D-097):** judul sticky "Dokumen LK | RUTA NN", tombol Scan Dokumen, dan dropdown kelompok yang sudah ada (disambungkan, bukan dibuat baru). Sebelum handoff, tanyakan user apakah tombol Scan Dokumen diarahkan ke `<HrScan>`.

- [ ] **Step 1:** Test: dropdown enam opsi berbentuk `01.1 Makanan (N)`; baris cara 2 menampilkan [24] tanpa [17]–[23]; mengisi konversi 1 memunculkan [16]; badge RUTA ikut temuan LK; `didata` naik untuk ruta berisi HR saja.
- [ ] **Step 2:** `npm test` — gagal.
- [ ] **Step 3:** Implementasi: atas halaman pemilih hari + scan dan status hari terisi; bawah dropdown kelompok dan satu kartu per baris LK. Kartu memuat kode, nama, cara, pasar (select), [13] + satuan, input [15], [16], [24]; rincian hari [6]–[12] dan [17]–[23] dibuka per kartu dengan tabel yang bisa digulir sendiri. Judul rincian menyebut nomor kolom formulir.
- [ ] **Step 4:** `npm test` dan webcheck (360 px, dua tema) lulus.
