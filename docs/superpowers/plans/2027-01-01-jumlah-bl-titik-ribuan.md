# Jumlah BL Titik Ribuan (T-097) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `parseJumlah` (edit manual BL) membaca titik ribuan sama seperti `splitJumlah` (jalur scan).

**Architecture:** Pola `RIBUAN` dan `parseAngka` di `hr-model.ts` diekspor dan dipakai ulang oleh `bl-model.ts`, sehingga kedua jalur punya satu aturan. Tidak ada salinan regex.

**Tech Stack:** TypeScript, `node:test`.

**Spec:** keputusan `D-111` (`node tools/memory.mjs get D-111`).

## Global Constraints

- `"1.500"` menjadi `1500`; `"1.5"`, `"1,5"`, dan `"0.500"` tetap desimal.
- Perilaku `splitJumlah`, `parseInteger`, dan `parseRupiah` tidak berubah.
- Kosong tetap `null`; isian tak terbaca tetap `"?"`.
- Tanpa paket baru. Kerja di `main` (`D-076`). Coder tidak commit atau push; commit dilakukan Reviewer.

## Review Focus

- `"1.500,5"` diharapkan `1500.5` (dites di Task 1).
- `"1.500.000"` diharapkan `1500000` (dites di Task 1).
- `"1,500"` diharapkan `1.5`: koma selalu desimal (dites di Task 1).
- `"01.500"` diharapkan `1.5`: angka depan 0 bukan ribuan (dites di Task 1).
- Angka tersimpan `1.125` yang kelak ditampilkan sebagai `"1.125"` lalu diurai ulang menjadi `1125`. Saat ini `setBlCell` belum dipanggil UI; editor BL nanti wajib menampilkan desimal dengan koma (`"1,125"`, dites di Task 1).

---

### Task 1: parseJumlah membaca titik ribuan

**Files:**
- Modify: `src/features/lembar/domain/hr-model.ts` (ekspor `RIBUAN` dan `parseAngka`)
- Modify: `src/features/lembar/domain/bl-model.ts` (`parseJumlah` dan komentarnya)
- Test: `tests/test_lembar_bl_model.test.ts`

**Interfaces:**
- Consumes: `const RIBUAN: RegExp` dan `function parseAngka(text: string): number` dari `./hr-model.ts`.
- Produces: `parseJumlah(text: unknown): BlCell` (tanda tangan tidak berubah).

- [ ] **Step 1: Tulis tes yang gagal**

Ganti judul tes lama `"parseJumlah: satu titik atau koma adalah desimal"` menjadi `"parseJumlah: titik atau koma tunggal adalah desimal"` (isinya tetap), lalu tambahkan sesudahnya:

```ts
test("parseJumlah: titik ribuan dibaca seperti splitJumlah (D-111)", () => {
  assert.equal(parseJumlah("1.500"), 1500);
  assert.equal(parseJumlah("1.500.000"), 1500000);
  assert.equal(parseJumlah("1.500,5"), 1500.5);
  assert.equal(parseJumlah("1,500"), 1.5);
  assert.equal(parseJumlah("1,125"), 1.125);
  assert.equal(parseJumlah("0.500"), 0.5);
  assert.equal(parseJumlah("01.500"), 1.5);
  for (const text of ["1.50.0", "1,500.5"]) assert.equal(parseJumlah(text), "?", text);
});
```

- [ ] **Step 2: Pastikan tes gagal**

Run: `node --test tests/test_lembar_bl_model.test.ts`
Expected: FAIL pada tes baru (`1.5 !== 1500`).

- [ ] **Step 3: Implementasi**

Di `hr-model.ts` tambahkan `export` pada `RIBUAN` dan `parseAngka`. Di `bl-model.ts`, `parseJumlah` menerima teks (tanpa spasi) yang cocok `RIBUAN` atau `/^\d+([.,]\d+)?$/`, mengubahnya dengan `parseAngka`, selain itu `"?"`. Perbarui komentar JSDoc agar menyebut titik ribuan (D-111).

- [ ] **Step 4: Verifikasi**

Run: `node --test tests/test_lembar_bl_model.test.ts` lalu `npm run typecheck`, `npm test`, `npm run build`.
Expected: semua exit 0, `fail 0`.

- [ ] **Step 5: Stage**

```bash
git add src/features/lembar/domain/hr-model.ts src/features/lembar/domain/bl-model.ts tests/test_lembar_bl_model.test.ts
```
