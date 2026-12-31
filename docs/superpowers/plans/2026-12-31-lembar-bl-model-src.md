# Model Baris BL dan Lembar BL di Dokumen RT (T-041, struktur `src/`)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Langkah memakai checkbox.

**Goal:** Dokumen RT dapat menyimpan lembar BL per bulan, dan cadangan naik ke versi 2.

**Architecture:** Model murni di `domain/bl-model.ts`, tipe di `domain/types.ts`, penyimpanan tetap lewat `data/rt-store.ts`. Tanpa UI dan tanpa database. Menggantikan Task 1 pada `2026-12-20-lembar-bantu-bl-blok-vi.md` (`D-086`).

**Tech Stack:** TypeScript, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-20-lembar-bantu-bl-blok-vi-design.md`, `D-056`.

## Global Constraints

- `tests/test_architecture.test.ts` (`D-060`): `domain/` dan `data/` tanpa React, impor relatif berakhiran `.ts`, tanpa `any` dan `@ts-ignore`.
- Sel `tgl`, `no`, `harga`, `nilai`, `cara`, `pasar`: bilangan bulat >= 0, `null`, atau `"?"`. `jumlah`: bilangan >= 0 (boleh desimal), `null`, atau `"?"`. `kode`: 10 digit, `""`, atau `"?"`. `satuan`: huruf besar, maks 20. `nama`: maks 120. Maks 200 baris per lembar.
- Kolom Keterangan, nama responden, dan alamat tidak disimpan.
- Tanpa paket baru.

## Review Focus

1. Dokumen lama tanpa `bl` di utama dan salinan cadangan ber-`bl: {}` tidak boleh dianggap bentrok.
2. Salinan yang hanya berbeda di `bl` harus muncul di `conflicts()` dan tidak terhapus.
3. `removeArtRow` tidak boleh menggeser atau menghapus kunci `dicek` berawalan `BL` (polanya juga berakhiran `#<angka>`).
4. Mengganti satu lembar tidak boleh mengubah lembar lain atau `dicek` miliknya.
5. Impor berkas versi 1 tetap berhasil.

## Task 1 (T-041)

**Files:**
- Create: `src/features/lembar/domain/bl-model.ts`, `tests/test_lembar_bl_model.test.ts`
- Modify: `src/features/lembar/domain/types.ts`, `src/features/lembar/data/rt-store.ts`, `tests/test_lembar_store.test.ts`

**Interfaces:**

`types.ts`:
- `BulanBl = 1 | 2`
- `BlCell = number | "?" | null`
- `BlRow = { tgl: BlCell; no: BlCell; kode: string; nama: string; jumlah: BlCell; satuan: string; harga: BlCell; nilai: BlCell; cara: BlCell; pasar: BlCell }`
- `BlLembar = { bulan: BulanBl; lembar: number; diubah: string; rows: BlRow[] }`
- `BlData = Record<string, BlLembar>`
- `RtDoc` menambah `bl: BlData`

`bl-model.ts` (mengekspor ulang tipe di atas):
- `BL_COLUMNS`: `tgl, no, kode, nama, jumlah, satuan, harga, nilai, cara, pasar`
- `parseInteger(text: unknown): BlCell`: spasi, titik, koma dibuang; `""` = `null`; selain angka = `"?"`
- `parseJumlah(text: unknown): BlCell`: satu titik atau koma = desimal
- `parseKode(text: unknown): string`: spasi dibuang; bukan angka = `"?"`
- `normalizeSatuan(text: unknown): string`
- `createBlRow(): BlRow`; `normalizeBlRow(raw: unknown): BlRow` (kunci hilang atau tak sah = `null`, teks = `""`)
- `nilaiHitung(row: BlRow): number | null` = `Math.round(jumlah * harga)`
- `splitKode(kode: string): { kom: string; kual: string } | null` (7 + 3 digit)
- `pasarEfektif(row: BlRow): number | "?"` (`null` = 1)
- `blKey(bulan: BulanBl, lembar: number): string` (`"1-3"`)
- `normalizeBlData(raw: unknown): BlData`: kunci dihitung ulang dari isi, diurutkan bulan lalu lembar, entri tak sah dibuang
- `setBlLembar(rt: RtDoc, bulan: BulanBl, lembar: number, rows: BlRow[], now?: () => Date): RtDoc`: ganti lembar itu saja, potong 200, hapus `dicek` berawalan `BL<bulan>-<lembar>/`; `RangeError` bila bulan bukan 1/2 atau lembar bukan bulat 1-999
- `removeBlLembar(rt, bulan, lembar): RtDoc`: juga hapus `dicek` lembar itu
- `setBlCell(rt, bulan, lembar, row: number, col, value: unknown): RtDoc`: lembar atau baris tak ada = `RangeError`
- `listBlLembar(rt): { bulan: BulanBl; lembar: number; jumlahBaris: number }[]`

`rt-store.ts`: `createRt` mengisi `bl: {}`; `normalizeRt` memakai `normalizeBlData`; `sameContent` membandingkan `art`, `dicek`, dan `normalizeBlData(bl)`; `EXPORT_VERSION = 2`, impor menerima 1 dan 2.

Di luar T-041 (tetap di T-085): `lk`, `toBlRows`, `nextBlLembarNumber`, `replaceBlBulan`.

- [ ] **Step 1:** Tes model. `parseInteger("125,000")` 125000; `"2.500.000"` 2500000; `"1 5"` 15; `""` `null`; `"-3"`, `"abc"` `"?"`. `parseJumlah("1,5")` 1.5; `"1,5,2"` `"?"`. `parseKode("121 100 5001")` `"1211005001"`; `"12110O5001"` `"?"`. `normalizeSatuan("  kali ")` `"KALI"`; `"12"` `""`. `nilaiHitung` jumlah 2.5 harga 1000 = 2500; jumlah `"?"` = `null`. `splitKode("1211005001")` `{kom:"1211005",kual:"001"}`; 9 digit `null`. `pasarEfektif` `null` = 1. `setBlLembar` 250 baris jadi 200; bulan 3 dan lembar 0 `RangeError`; mengganti `1-2` membiarkan `1-3`, `2-2`, dan `dicek` `BL1-3/...`. `setBlCell` harga `"3.000"` = 3000, RT lama tak berubah. `normalizeBlData` membuang `"5-1"` dan lembar 1000.
- [ ] **Step 2:** Jalankan `npm test`; harus GAGAL karena modul belum ada.
- [ ] **Step 3:** Implementasi `bl-model.ts` dan tipe.
- [ ] **Step 4:** Tes store: kelima butir Review Focus; `createRt` memuat `bl: {}`; ekspor `versi: 2` pulang-pergi mempertahankan `bl`; impor versi 3 `ImportError`. Perbarui ekspektasi lama `versi: 1` pada ekspor dan uji versi asing `versi: 2` menjadi `3`. Pastikan GAGAL.
- [ ] **Step 5:** Ubah `rt-store.ts`; `removeArtRow` melewati kunci berawalan `BL`.
- [ ] **Step 6:** `npm run typecheck`, `npm test`, `npm run build`, `node tools/webcheck.mjs run tests/browser/lembar_scenario.mjs --root dist` lulus.
