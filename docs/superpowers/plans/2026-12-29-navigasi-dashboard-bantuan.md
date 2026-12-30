# Navigasi RUTA, Dashboard, dan Bantuan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans atau superpowers:subagent-driven-development, task demi task.

**Goal:** Sidebar per RUTA, halaman Dashboard dan Bantuan, sesuai spec bagian 1–4.

**Architecture:** Logika simpan RT diangkat dari `DokumenS.tsx` ke satu provider yang dipakai drawer, halaman RUTA, dan Dashboard. Navigasi berupa state `Route` di `App.tsx`, tanpa router.

**Tech Stack:** React 19, Tailwind 4, shadcn `base-nova` (`@base-ui/react`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-29-navigasi-dashboard-lk-design.md`

## Global Constraints

- Aturan `.rules/ui.md`: target sentuh >= 44 px, status tidak hanya warna, token semantik.
- Tahun 2027; nomor ruta baru 1–10; offline-first; dependensi baru versi exact berumur >= 14 hari.
- Coder tidak commit (core.md butir 4); tiap task berakhir dengan `npm run typecheck`, `npm test`, `npm run build` lulus, dan untuk UI `node tools/webcheck.mjs` sesuai `.rules/web-testing.md`.

## Review Focus

1. Data lama `2027-T1-1` dan `2027-T1-01` sekaligus: keduanya tetap ada, petugas diberi tahu.
2. Draf scan belum disimpan lalu pindah menu: dialog "Buang hasil scan?" muncul.
3. IndexedDB tidak tersedia: badge dan Dashboard tetap terbaca dari cadangan.
4. Data percobaan tahun 2026: tidak tampil, tetapi ikut ekspor.
5. `jadwal.json` gagal dimuat atau berisi tanggal tak sah: Dashboard tetap tampil, baris rusak dilewati.

---

### Task 1: Nomor ruta, periode, dan normalisasi data lama

**Files:**
- Create: `src/features/lembar/domain/ruta.ts`
- Modify: `src/features/lembar/data/rt-store.ts`
- Test: `tests/test_lembar_ruta.test.ts` (baru), `tests/test_lembar_store.test.ts`

**Interfaces (Produces):**
- `TAHUN = 2027`
- `parseNomorRuta(input: string): number | null`
- `formatNomorRuta(nomor: number): string`
- `defaultTriwulan(now: Date): 1|2|3|4`
- `createRtStore(...).migrate(): Promise<{ dipindah: number; bentrok: string[] }>`

- [ ] **Step 1: Tulis test**

```ts
for (const s of ["1", "01", "001", "0001", " 1 "]) assert.equal(parseNomorRuta(s), 1)
for (const s of ["", "0", "11", "1a", "-1", "1.0"]) assert.equal(parseNomorRuta(s), null)
assert.equal(formatNomorRuta(1), "01")
assert.equal(formatNomorRuta(10), "10")
assert.equal(defaultTriwulan(new Date(2026, 11, 29)), 1)
assert.equal(defaultTriwulan(new Date(2027, 4, 1)), 2)
assert.equal(defaultTriwulan(new Date(2028, 0, 1)), 4)
assert.equal(normalizeRt({ tahun: 2027, triwulan: 1, nomorRt: "001" })!.id, "2027-T1-01")
assert.equal(normalizeRt({ tahun: 2027, triwulan: 1, nomorRt: "25" })!.nomorRt, "25")
```
Test `migrate`: dokumen `-1` sendirian menjadi `-01` (yang lama terhapus, `diubah` tetap); `-1` bersama `-01` dibiarkan dan id `-1` masuk `bentrok`.

- [ ] **Step 2:** `npm test` — gagal karena modul belum ada.
- [ ] **Step 3:** Implementasi. Bentuk baku = `String(Number(x)).padStart(2, "0")`. `migrate` membaca dokumen mentah dari backend dan menghapus yang lama hanya sesudah `put` berhasil. `list()` dan `get()` tidak boleh menyembunyikan dokumen bentrok.
- [ ] **Step 4:** `npm test` lulus; sesuaikan ekspektasi id lama di test yang ada.

### Task 2: Provider penyimpanan RT

Refactor tanpa perubahan perilaku; `test_lembar_view` dan `lembar_scenario` adalah jaring pengaman.

**Files:**
- Create: `src/features/lembar/ui/LembarProvider.tsx`
- Modify: `src/features/lembar/ui/DokumenS.tsx`, `src/features/lembar/index.ts`, `src/app/providers.tsx`

**Interfaces (Produces):** `useLembar()` mengembalikan
`{ ready: Promise<void>; triwulan; setTriwulan(q); rts: RtDoc[]; findings(rt): Finding[]; addRt(nomor: number): Promise<"ok" | "ada">; updateRt(id, fn: (rt: RtDoc) => RtDoc): void; saveRt(next: RtDoc): Promise<boolean>; isBlocked(id): boolean; guard(run: () => void): void; setDraftGuard(active: boolean, discard?: () => void): void; storageState; conflicts; resolve(id, pilihan); exportAll(): Promise<void>; importFile(file: File): Promise<{ text: string; failed: boolean }>; importBlockReason: string }`

- [ ] **Step 1:** Jalankan `npm test` dan webcheck `lembar_scenario` sebagai baseline; catat hasilnya.
- [ ] **Step 2:** Pindahkan antrean simpan, bentrok, ekspor/impor, `unloadGuard`, dan dialog buang draf ke provider. Simpan urutan dan komentar D-078/D-079/D-082. `migrate()` dipanggil sesudah `heal()`; `bentrok` ditampilkan sebagai `Alert`. Periode memakai `TAHUN`, `defaultTriwulan`, kunci `spkrt-periode` (galat storage diabaikan).
- [ ] **Step 3:** Test baru: `setTriwulan(3)` lalu muat ulang provider menghasilkan 3.
- [ ] **Step 4:** Ulangi baseline; hanya beda pada input tahun yang dihapus (perbarui test dan skenarionya).

### Task 3: Sidebar RUTA, Keterangan ART, Ringkasan

**Files:**
- Create: `src/app/routes.ts`, `src/features/lembar/ui/KeteranganArt.tsx`, `src/features/lembar/ui/Ringkasan.tsx`, `src/features/lembar/ui/FindingBadges.tsx`
- Modify: `src/app/App.tsx`, `src/app/AppDrawer.tsx`
- Delete: `src/features/lembar/ui/DokumenS.tsx` (isinya pindah ke `KeteranganArt`)
- Test: `tests/test_lembar_view.test.ts`, `tests/browser/lembar_scenario.mjs`, `tests/browser/shell_scenario.mjs`

**Interfaces (Produces):**
```ts
export type Route =
  | { view: "cari" | "dashboard" | "bantuan" }
  | { view: "art" | "lk" | "s" | "ringkasan"; nomor: number }
export function countLevels(findings: Finding[]): { error: number; warning: number } // abaikan dicek
```

- [ ] **Step 1:** Test: `countLevels` mengabaikan `dicek: true`; drawer dengan RUTA 01 (1 error) menampilkan teks "1 error"; membuka RUTA 02 menutup RUTA 01; "Tambah RUTA" menerima `0001` sebagai "RUTA 01" dan menolak `11`; layar awal tetap Pencarian Kode.
- [ ] **Step 2:** `npm test` — gagal.
- [ ] **Step 3:** Implementasi. `data-role`: `nav-dashboard`, `nav-cari`, `nav-lembar`, `nav-ruta` (+`data-nomor`), `nav-art`, `nav-lk`, `nav-s`, `nav-ringkasan`, `nav-bantuan`, `nav-ruta-add`. Tombol induk memakai `aria-expanded`. Navigasi lewat `guard`. LK dan S sementara `Empty` "Belum tersedia". Drawer menggulung; footer tetap di bawah.
- [ ] **Step 4:** `npm test` dan webcheck lulus (lebar 360 px tanpa gulir samping, dua tema).

### Task 4: Dashboard

**Files:**
- Create: `src/features/dashboard/ui/DashboardPage.tsx`, `src/features/dashboard/domain/stats.ts`, `src/features/dashboard/index.ts`
- Modify: `src/app/App.tsx`, `src/app/AppDrawer.tsx` (hapus tombol Cadangan, D-092), `src/features/lembar/ui/Cadangan.tsx` (blok lama, D-092)
- Test: `tests/test_dashboard.test.ts`, `tests/browser/lembar_scenario.mjs`

**Wajib dipertahankan (D-096, D-097):** pemilih `dash-triwulan` di `PeriodeDashboard` (jangan buat pemilih kedua), tombol Tambah RUTA di bawah isi saat triwulan kosong (rata kiri), periode di kepala drawer, judul sticky, toast status `utama`, tombol Scan Dokumen di LK dan S. Animasi kartu dan paket mengikuti spec `2026-12-30-dashboard-design.md` bagian T-078.

**Interfaces (Produces):** `dashboardStats(rts: RtDoc[], findings: (rt: RtDoc) => Finding[]): { didata: number; total: 10; error: number; warning: number }`

- [ ] **Step 1:** Test: ruta tanpa baris tidak dihitung `didata`; ruta nomor > 10 tidak dihitung; error dan peringatan dijumlah lintas ruta tanpa yang `dicek`; `test_architecture` tetap lulus.
- [ ] **Step 2:** `npm test` — gagal.
- [ ] **Step 3:** Implementasi: `data-role` `dash-didata`, `dash-error`, `dash-warning`, `dash-export`, `dash-import`. Ketuk error/peringatan menampilkan daftar ruta bersangkutan, tiap baris membuka Ringkasan.
- [ ] **Step 4:** `npm test` dan webcheck (ekspor lalu impor dari Dashboard) lulus.

### Task 5: Kalender jadwal

**Files:**
- Create: `public/data/jadwal.json` (`[]`), `src/features/dashboard/domain/jadwal.ts`, `src/features/dashboard/ui/JadwalCard.tsx`, komponen `calendar` dan `card` di `src/components/ui/`
- Modify: `DashboardPage.tsx`, `package.json`, konfigurasi precache di Vite bila `.json` ini belum tercakup
- Test: `tests/test_dashboard.test.ts`, `tests/test_sw.test.ts`

**Interfaces (Produces):** `parseJadwal(raw: unknown): { tanggal: string; judul: string }[]`; `acaraPada(list, date: Date)`

- [ ] **Step 1:** Review D-073 untuk `@reui/c-calendar-22`: dependensi (versi, tanggal rilis >= 14 hari, ukuran bundle), kompatibilitas Base UI, target sentuh. Tulis hasilnya di laporan; bila memakai Radix, berhenti dan `blocked`.
- [ ] **Step 2:** Test: `parseJadwal` membuang `2027-02-30`, judul kosong, dan non-array menjadi `[]`; `acaraPada` memakai tanggal lokal (bukan UTC); `jadwal.json` masuk precache.
- [ ] **Step 3:** Pasang komponen dan implementasi; sel tanggal >= 44 px, tanggal berjadwal ditandai titik + `aria-label`; daftar kosong: "Tidak ada acara."
- [ ] **Step 4:** `npm test`, build, webcheck (termasuk offline) lulus.

### Task 6: Bantuan

**Files:**
- Create: `public/data/tautan.json` (`[]`), `src/features/bantuan/ui/BantuanPage.tsx`, `src/features/bantuan/domain/tautan.ts`, `src/features/bantuan/index.ts`
- Modify: `src/app/App.tsx`
- Test: `tests/test_bantuan.test.ts`, `tests/test_sw.test.ts`

**Interfaces (Produces):** `parseTautan(raw: unknown): { judul: string; url: string }[]`

- [ ] **Step 1:** Test: hanya URL `https:` yang lolos (`javascript:` dan `http:` dibuang); daftar kosong menampilkan "Tautan belum diisi."; panduan memuat "aistudio.google.com/apikey"; `tautan.json` masuk precache.
- [ ] **Step 2:** `npm test` — gagal.
- [ ] **Step 3:** Implementasi; tautan `target="_blank" rel="noreferrer"`, saat offline diberi keterangan "Butuh internet".
- [ ] **Step 4:** `npm test` dan webcheck lulus.
