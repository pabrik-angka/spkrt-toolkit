# Scan Dokumen: Tindak Lanjut Review T-019 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Timeout yang terjadi saat membaca body respons Gemini dilaporkan sebagai batas waktu, dan draf rusak di `localStorage` dibentuk ulang menjadi baris utuh sebelum sampai ke UI.

**Architecture:** Dua perbaikan kecil pada modul murni `pages/scan/` yang sudah di-commit (T-016, T-019). `rows.js` memiliki model baris, jadi pembentukan ulang baris (`normalizeRow`) ditaruh di sana dan dipakai `store.loadDraft`. `gemini.js` hanya mendapat satu cabang galat baru. Tanpa DOM, tanpa perubahan signature publik yang ada.

**Tech Stack:** ES module, `node --test`.

**Spec:** `D-035` di `.memory/decisions.md` (melengkapi `D-034` butir 1b dan 1c); dasar temuan: handoff Reviewer T-019 ke Planner (arsip `.agents/inbox/planner.md`); spesifikasi induk `docs/superpowers/specs/2026-12-15-scan-dokumen-design.md`.

## Global Constraints

- `ScanError.kind` tetap tepat lima nilai: `key`, `offline`, `busy`, `bad-response`, `http`.
- Signature yang ada tidak berubah: `readTable`, `parseResponse`, `createRow`, `chooseCode`, `editField`, `needsAttention`, `createStore`. Satu tambahan: `normalizeRow` (lihat Interfaces).
- Tanpa DOM, `localStorage` langsung, `innerHTML`; API key tidak muncul di log, URL, atau berkas (tes memakai `"k"`).
- Hanya lima path di Task 1 yang berubah; `MODELS`, `FIELDS`, dan berkas lain di `pages/scan/` tidak diubah.
- Pesan galat berbahasa Indonesia dan tidak menyebut API key.

## Review Focus

- Draf berisi baris dengan `kode` string tetapi `lk` atau `s` hilang: baris dianggap belum berkode (`kode`, `lk`, `s` semuanya `null`), supaya UI T-018 tidak membaca `row.lk.label` dari `null` dengan `kode` terisi.
- Draf berisi nilai bertipe salah pada kolom teks (angka, objek): menjadi string kosong, bukan `"5"` atau `"[object Object]"`.
- `res.json()` gagal karena JSON rusak biasa (bukan timeout): tetap `bad-response`.
- Baris draf utuh yang sah (hasil `chooseCode` dengan calon): lolos `saveDraft` lalu `loadDraft` tanpa perubahan.

---

### Task 1: Pesan timeout saat membaca body dan normalisasi draf (T-020)

**Files:**
- Modify: `pages/scan/gemini.js`, `pages/scan/rows.js`, `pages/scan/store.js`
- Test: `tests/test_scan_gemini.test.js`, `tests/test_scan_rows.test.js` (tes `store` berada di berkas rows)

**Interfaces:**
- Consumes: `FIELDS` dari `./gemini.js` (sudah diimpor `rows.js`); `createRow(read)` dari `rows.js`.
- Produces: `normalizeRow(raw: unknown) => Row` di `pages/scan/rows.js`. Aturan: kolom `FIELDS` bernilai string bila `typeof === "string"`, selain itu `""`; `kode` dipertahankan hanya bila string berpola `^\d{10}$` DAN `lk` dan `s` keduanya objek biasa, selain itu `kode`, `lk`, `s` semuanya `null`; `candidates` = elemen objek biasa dari array, selain itu `[]`. `store.loadDraft()` memanggil `normalizeRow` untuk tiap elemen objek biasa dan tetap mengembalikan `[]` untuk JSON rusak atau bukan array.
- `store.js` menambah satu impor: `import { normalizeRow } from "./rows.js"` (tidak ada siklus: `rows.js` hanya mengimpor `gemini.js`).

- [ ] **Step 1: Tulis tes (dua merah, sisanya hijau)**

Di `tests/test_scan_gemini.test.js`, dua tes baru memakai `fetchImpl` palsu yang mengembalikan `{ ok: true, status: 200, json }`:

```js
test("timeout saat membaca body menjadi offline dengan pesan batas waktu", async () => {
  const json = async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); };
  const fetchImpl = async () => ({ ok: true, status: 200, json });
  await assert.rejects(
    readTable({ imageBase64: "x", apiKey: "k", fetchImpl, timeoutMs: 60000 }),
    (e) => e instanceof ScanError && e.kind === "offline" && /batas waktu/i.test(e.message) && /60 detik/.test(e.message),
  );
});

test("body JSON rusak biasa tetap bad-response", async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("x"); } });
  await assert.rejects(
    readTable({ imageBase64: "x", apiKey: "k", fetchImpl }),
    (e) => e instanceof ScanError && e.kind === "bad-response",
  );
});
```

Di `tests/test_scan_rows.test.js` (impor tambahan `FIELDS` dari `../pages/scan/gemini.js`):
- Ubah tes `store: loadDraft hanya mengembalikan elemen objek biasa`: untuk `[1, null, "x", [], { jenis: "A" }]` kini tegaskan `loadDraft().length === 1` dan `loadDraft()[0].jenis === "A"` (bukan `deepEqual` ke `{ jenis: "A" }`).
- Tes baru `store: loadDraft membentuk ulang baris rusak menjadi baris utuh`: draf `[{}, { jenis: 5, kode: 7, lk: "x", candidates: [1, { kode: "0111001999" }] }, { jenis: "A", kode: "0111001999" }]`. Tegaskan: panjang 3; tiap baris memiliki semua `FIELDS` bertipe string; baris 1 `jenis === ""`; ketiga baris `kode`, `lk`, `s` bernilai `null` (baris 3 berkode string tetapi tanpa `lk` dan `s`); `rows[1].candidates` `deepEqual` `[{ kode: "0111001999" }]`.
- Tes baru `store: baris utuh lolos simpan lalu muat tanpa berubah`: `const row = { ...chooseCode(createRow(READ), CHOICE), candidates: [{ kode: CHOICE.kode }] }`; `saveDraft([row])`; `loadDraft()` `deepEqual` `[row]`. `CHOICE.kode` harus 10 digit dan `CHOICE.lk`, `CHOICE.s` objek (sudah demikian di tes yang ada; bila tidak, sesuaikan `CHOICE` tanpa mengubah tes lain).

- [ ] **Step 2: Jalankan, pastikan merah yang tepat**

Run: `node --test tests/test_scan_gemini.test.js tests/test_scan_rows.test.js`
Expected: tepat dua FAIL (`timeout saat membaca body ...` karena hasilnya `bad-response`; `loadDraft membentuk ulang ...`), tes lain hijau (tes ubahan dan tes baris utuh langsung hijau; kepekaannya dibuktikan mutasi).

- [ ] **Step 3: Implement `normalizeRow(raw) => Row` di `pages/scan/rows.js`**

Satu helper lokal `isPlainObject`; pakai `createRow` untuk kolom teks tidak dipakai langsung karena nilai non-string harus `""` (bukan `String(x)`); aturan lengkap di Interfaces.

- [ ] **Step 4: Ubah `loadDraft` di `pages/scan/store.js`**

`rows.filter(isPlainObject).map(normalizeRow)`; `isPlainObject` tetap lokal di `store.js`. `saveDraft`, `getKey`, `setKey` tidak berubah.

- [ ] **Step 5: Ubah `readTable` di `pages/scan/gemini.js`**

Ganti `parseResponse(await res.json().catch(() => null))` dengan pembacaan body yang menangkap galat: bila `error?.name` adalah `TimeoutError` atau `AbortError`, lempar `ScanError("offline", ...)` dengan pesan yang sama persis dengan cabang `fetchImpl` (satu fungsi pembuat pesan bersama, bukan salinan teks); galat lain pada `res.json()` tetap menjadi `null` lalu `parseResponse(null)` (`bad-response`).

- [ ] **Step 6: Jalankan tes**

Run: `node --test tests/test_scan_gemini.test.js tests/test_scan_rows.test.js tests/test_scan_match.test.js`
Expected: semua PASS. Lalu `node --test tests/*.test.js`: `# fail 0`, jumlah = 162 + 4 tes baru (laporkan angka sebenarnya); Python `unittest discover` 30/30.

- [ ] **Step 7: Mutasi sementara pada salinan di luar repo (satu per satu, tiap mutan harus memerahkan tes yang dimaksud)**

(a) `loadDraft` tanpa `normalizeRow` (hanya filter) -> tes pembentukan ulang merah; (b) `normalizeRow` mempertahankan `kode` walau `lk` atau `s` bukan objek -> tes pembentukan ulang merah (baris 3); (c) kolom teks memakai `String(x)` -> tes pembentukan ulang merah (`jenis` 5 menjadi `"5"`); (d) cabang timeout pada `res.json()` dihapus -> tes timeout merah; (e) semua galat `res.json()` dianggap offline -> tes `bad-response` merah. Bila ada mutan selamat, perbaiki tes, bukan kode.

- [ ] **Step 8: Stage dan handoff**

```bash
git add pages/scan/gemini.js pages/scan/rows.js pages/scan/store.js tests/test_scan_gemini.test.js tests/test_scan_rows.test.js
```
`git diff --cached --check` bersih; tepat lima path ter-stage; Reviewer yang commit (pesan diawali `T-020:`).
