# Formatter Halaman & Navigator Hierarki (T-008) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menyediakan dua modul logika murni untuk UI pencarian Jalur A: formatter badge halaman kuesioner (`pages/search/format.js`) dan navigator tree `data/hierarchy.json` (`pages/search/drilldown.js`), lengkap dengan test `node --test`.

**Architecture:** Dua ES module mandiri tanpa `import`, tanpa DOM, tanpa jaringan atau DB. `format.js` mengubah satu baris `komoditas` atau satu node hierarki menjadi view-model (label, jenis badge, teks badge) tanpa memilih warna atau markup. `drilldown.js` mengindeks tree bersarang sekali jalan sehingga cari node, anak, dan breadcrumb berjalan O(1). Pemetaan ke DaisyUI dan DOM adalah urusan T-009.

**Tech Stack:** Native ES Modules (browser dan Node), `node --test` bawaan Node `v22.20.0`, tanpa dependensi baru.

**Spec:** `.memory/decisions.md` (`D-010` butir 3, 4, 7; `D-013` butir 2; `D-014` butir 3; `D-016` butir 1), `doc/review.ai/audit_T-004.md`. Plan ini menggantikan Task 3 pada `docs/superpowers/plans/2026-12-04-jalur-a-pencarian-komoditas.md` (Task 1, 2, 4, 5 pada plan itu tidak berubah).

## Global Constraints

- **Zero Build (`D-001`):** ES module native; dilarang bundler, transpiler, `npm install`, dan `package.json`.
- **Modul mandiri:** `pages/search/format.js` dan `pages/search/drilldown.js` tidak boleh punya `import`, tidak boleh memakai `document`, `window`, `localStorage`, atau API khusus Node. Keduanya tidak saling mengimpor.
- **Label `D-016` butir 1 (nilai persis):** `exact` -> `badgeText` `Pasti`; `fallback_kelas` -> `Rentang Kelas`; `derived` -> `Rentang Kategori`; `none` -> `label` `Tidak tercetak` (termasuk 7 komoditas tanpa halaman di kedua kuesioner, `D-014`).
- **Rentang halaman** ditulis dengan en dash `–` (U+2013), bukan tanda hubung `-`.
- **Kontrak data:** node `hierarchy.json` (`D-010` butir 7) memuat `kode` (kumulatif 2/3/4 digit), `kode_kom`, `nama`, `level`, `hal_lk_min`, `hal_lk_max`, `method_lk`, `hal_s_min`, `hal_s_max`, `method_s`, `children`; node `KELAS` berisi `children: []`; `method_*` pada hierarki hanya `derived` atau `none` (`D-010` butir 4); pada baris `komoditas` DB: `exact`, `fallback_kelas`, atau `none` (`D-010` butir 3).
- **Data read-only:** test boleh membaca `data/hierarchy.json`, tidak boleh mengubahnya; file di `doc/` dan `data/` tidak disentuh.
- **Perintah:** `node --test` TANPA argumen untuk suite penuh (`node --test tests/` gagal di Node 22); Python `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py` TANPA tanda kutip pada pola.
- **Tanpa commit oleh Coder:** langkah "Commit" diganti "stage + handoff"; hanya Reviewer yang commit (`.rules/protocol-inbox.md`, bagian Rollback dan Commit).

## Review Focus

Lima kondisi yang disiratkan spec dan data tetapi tidak diuji plan lama (Task 3), paling mungkin muncul di lapangan lebih dulu:

1. **Satu kuesioner kosong, yang lain berhalaman (kasus biasa, bukan galat):** LK `none` untuk 2141 kode, S `none` untuk 1079 kode. Sisi kosong tampil `Tidak tercetak`, kartu tetap `hasAnyPage: true` -> test 6.
2. **`exact` pada dua halaman bersebelahan:** `Hal. 3–4`, badge tetap `Pasti` (audit T-004: 0 kode `exact` yang halamannya tidak terwakili min/max, jadi rentang ini benar) -> test 2.
3. **`fallback_kelas` lebar 0** (28 baris LK, 259 baris S): `Perkiraan Hal. 10`, bukan `10–10` -> test 2.
4. **Data janggal tidak boleh tampil sebagai `Pasti`:** `method` `exact` tetapi halaman `null` dibaca sebagai `none`; `method` atau `side` tak dikenal melempar error -> test 3 dan 4.
5. **Kode hierarki tak ada atau `null`** (mis. tombol kembali pada akar, kode basi dari state lama): hasil kosong, bukan exception; urutan 12 kelompok tidak boleh diubah -> test 9 dan 10. Kontrak data nyata dikunci di test 11, dan batas "tanpa DOM, tanpa import" di test 12.

---

## File Structure

| File | Tanggung jawab |
| --- | --- |
| `pages/search/format.js` | `formatPageBadge` dan `formatCommodityCard`: view-model teks badge halaman untuk baris `komoditas` maupun node hierarki |
| `pages/search/drilldown.js` | `createHierarchyNavigator`: indeks tree `hierarchy.json` (akar, node, anak, breadcrumb) |
| `tests/test_search_logic.test.js` | 12 test `node --test` untuk kedua modul, termasuk satu test atas `data/hierarchy.json` nyata |

---

### Task 1 (`T-008`): Formatter Halaman & Navigator Drill-down

**Files:**

- Create: `pages/search/format.js`
- Create: `pages/search/drilldown.js`
- Test: `tests/test_search_logic.test.js` (baru)

**Interfaces:**

- Consumes: hanya bentuk data `D-010` (baris `komoditas` dan node `hierarchy.json`); tidak ada modul lain.
- Produces (dipakai T-009):

```
PageBadge     = { label: string, badge: "exact" | "fallback_kelas" | "derived" | "none",
                  badgeText: string, isRange: boolean, isEmpty: boolean }
CommodityCard = { id: number | null, kode: string | null, kode_kom: string, nama: string,
                  level: string | null, lk: PageBadge, s: PageBadge, hasAnyPage: boolean }

pages/search/format.js
  formatPageBadge(row: object, side: "lk" | "s"): PageBadge
  formatCommodityCard(row: object): CommodityCard

pages/search/drilldown.js
  createHierarchyNavigator(hierarchyDoc: { items: HierarchyNode[] }): {
    getRoots(): HierarchyNode[],
    getNode(kode: string | null | undefined): HierarchyNode | null,
    getChildren(kode: string | null | undefined): HierarchyNode[],
    getBreadcrumbs(kode: string | null | undefined): HierarchyNode[]   // akar -> node itu sendiri
  }
```

`CommodityCard` sengaja dipakai untuk baris `komoditas` (membawa `id` untuk modal kualitas T-009) dan node hierarki (membawa `kode` untuk `selectHierarchy`); field yang tidak ada pada sumbernya bernilai `null`. Ini satu-satunya penyimpangan bentuk dari Task 3 lama.

- [ ] **Step 1: Tulis `tests/test_search_logic.test.js`**

```javascript
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  formatCommodityCard,
  formatPageBadge,
} from "../pages/search/format.js";
import { createHierarchyNavigator } from "../pages/search/drilldown.js";

const ROOT = path.resolve(import.meta.dirname, "..");

const node = (kode, level, children = []) => ({
  kode,
  kode_kom: kode.padEnd(7, "0"),
  nama: `N${kode}`,
  level,
  children,
});

const sampleDoc = {
  items: [
    node("01", "KELOMPOK", [
      node("011", "SUBKELOMPOK", [node("0111", "KELAS")]),
    ]),
  ],
};

// 1
test("formatPageBadge distinguishes exact, fallback_kelas, derived, and none", () => {
  assert.deepEqual(
    formatPageBadge({ hal_lk_min: 2, hal_lk_max: 2, method_lk: "exact" }, "lk"),
    { label: "Hal. 2", badge: "exact", badgeText: "Pasti", isRange: false, isEmpty: false },
  );
  assert.deepEqual(
    formatPageBadge({ hal_lk_min: 10, hal_lk_max: 32, method_lk: "fallback_kelas" }, "lk"),
    { label: "Perkiraan Hal. 10–32", badge: "fallback_kelas", badgeText: "Rentang Kelas", isRange: true, isEmpty: false },
  );
  assert.deepEqual(
    formatPageBadge({ hal_s_min: 5, hal_s_max: 19, method_s: "derived" }, "s"),
    { label: "Rentang Hal. 5–19", badge: "derived", badgeText: "Rentang Kategori", isRange: true, isEmpty: false },
  );
  assert.deepEqual(
    formatPageBadge({ hal_lk_min: null, hal_lk_max: null, method_lk: "none" }, "lk"),
    { label: "Tidak tercetak", badge: "none", badgeText: "Kosong", isRange: false, isEmpty: true },
  );
});

// 2
test("formatPageBadge shows adjacent exact pages as a range and a one-page fallback without range", () => {
  assert.deepEqual(
    formatPageBadge({ hal_s_min: 3, hal_s_max: 4, method_s: "exact" }, "s"),
    { label: "Hal. 3–4", badge: "exact", badgeText: "Pasti", isRange: true, isEmpty: false },
  );
  assert.deepEqual(
    formatPageBadge({ hal_lk_min: 10, hal_lk_max: 10, method_lk: "fallback_kelas" }, "lk"),
    { label: "Perkiraan Hal. 10", badge: "fallback_kelas", badgeText: "Rentang Kelas", isRange: false, isEmpty: false },
  );
});

// 3
test("formatPageBadge treats missing pages as none even when method claims otherwise", () => {
  const none = { label: "Tidak tercetak", badge: "none", badgeText: "Kosong", isRange: false, isEmpty: true };
  assert.deepEqual(
    formatPageBadge({ hal_lk_min: null, hal_lk_max: null, method_lk: "exact" }, "lk"),
    none,
  );
  assert.deepEqual(formatPageBadge({}, "s"), none);
});

// 4
test("formatPageBadge rejects an unknown side and an unknown method with pages", () => {
  assert.throws(
    () => formatPageBadge({ hal_lk_min: 1, hal_lk_max: 1, method_lk: "exact" }, "x"),
    /side/i,
  );
  assert.throws(
    () => formatPageBadge({ hal_lk_min: 1, hal_lk_max: 1, method_lk: "manual" }, "lk"),
    /method/i,
  );
});

// 5
test("formatCommodityCard flags hasAnyPage false when both LK and S are none", () => {
  const card = formatCommodityCard({
    id: 7, kode_kom: "0139001", nama: "ARAK", level: "KOMODITAS",
    hal_lk_min: null, hal_lk_max: null, method_lk: "none",
    hal_s_min: null, hal_s_max: null, method_s: "none",
  });
  assert.equal(card.hasAnyPage, false);
  assert.equal(card.lk.isEmpty, true);
  assert.equal(card.s.isEmpty, true);
  assert.equal(card.id, 7);
  assert.equal(card.kode, null);
  assert.equal(card.kode_kom, "0139001");
  assert.equal(card.nama, "ARAK");
  assert.equal(card.level, "KOMODITAS");
});

// 6
test("formatCommodityCard keeps hasAnyPage true when only one questionnaire has pages", () => {
  const card = formatCommodityCard({
    id: 10, kode_kom: "0111001", nama: "BERAS LOKAL", level: "KOMODITAS",
    hal_lk_min: null, hal_lk_max: null, method_lk: "none",
    hal_s_min: 5, hal_s_max: 5, method_s: "exact",
  });
  assert.equal(card.hasAnyPage, true);
  assert.equal(card.lk.isEmpty, true);
  assert.equal(card.s.label, "Hal. 5");
});

// 7
test("formatCommodityCard accepts a hierarchy node and carries kode for drill-down", () => {
  const card = formatCommodityCard({
    kode: "01", kode_kom: "0100000", nama: "MAKANAN", level: "KELOMPOK",
    hal_lk_min: 2, hal_lk_max: 88, method_lk: "derived",
    hal_s_min: null, hal_s_max: null, method_s: "none", children: [],
  });
  assert.equal(card.kode, "01");
  assert.equal(card.id, null);
  assert.equal(card.lk.badgeText, "Rentang Kategori");
  assert.equal(card.lk.label, "Rentang Hal. 2–88");
  assert.equal(card.s.isEmpty, true);
});

// 8
test("createHierarchyNavigator resolves roots, children, and breadcrumbs", () => {
  const nav = createHierarchyNavigator(sampleDoc);
  assert.equal(nav.getRoots().length, 1);
  assert.equal(nav.getNode("011").nama, "N011");
  assert.equal(nav.getChildren("01")[0].kode, "011");
  assert.deepEqual(nav.getBreadcrumbs("0111").map((n) => n.kode), ["01", "011", "0111"]);
  assert.deepEqual(nav.getBreadcrumbs("01").map((n) => n.kode), ["01"]);
});

// 9
test("createHierarchyNavigator returns empty results for unknown, null, or leaf codes", () => {
  const nav = createHierarchyNavigator(sampleDoc);
  assert.equal(nav.getNode("9999"), null);
  assert.equal(nav.getNode(null), null);
  assert.deepEqual(nav.getChildren("9999"), []);
  assert.deepEqual(nav.getChildren("0111"), []);
  assert.deepEqual(nav.getBreadcrumbs("9999"), []);
  assert.deepEqual(nav.getBreadcrumbs(undefined), []);
});

// 10
test("createHierarchyNavigator keeps roots in document order and returns copies", () => {
  const nav = createHierarchyNavigator({
    items: [node("02", "KELOMPOK"), node("01", "KELOMPOK"), node("10", "KELOMPOK")],
  });
  assert.deepEqual(nav.getRoots().map((n) => n.kode), ["02", "01", "10"]);
  nav.getRoots().pop();
  assert.equal(nav.getRoots().length, 3);
});

// 11
test("real data/hierarchy.json satisfies the D-010 contract through navigator and formatter", () => {
  const doc = JSON.parse(
    fs.readFileSync(path.join(ROOT, "data", "hierarchy.json"), "utf8"),
  );
  const nav = createHierarchyNavigator(doc);
  const depth = { KELOMPOK: 1, SUBKELOMPOK: 2, KELAS: 3 };
  const seen = new Set();
  const visit = (n) => {
    assert.ok(!seen.has(n.kode), `kode ganda: ${n.kode}`);
    seen.add(n.kode);
    assert.ok(n.level in depth, `level tak dikenal: ${n.level}`);
    const trail = nav.getBreadcrumbs(n.kode);
    assert.equal(trail.length, depth[n.level], `panjang breadcrumb ${n.kode}`);
    assert.equal(trail.at(-1), nav.getNode(n.kode));
    if (n.level === "KELAS") assert.deepEqual(nav.getChildren(n.kode), []);
    assert.ok(["derived", "none"].includes(n.method_lk), `method_lk ${n.kode}`);
    assert.ok(["derived", "none"].includes(n.method_s), `method_s ${n.kode}`);
    const card = formatCommodityCard(n);
    assert.equal(card.lk.badge, n.method_lk, `badge lk ${n.kode}`);
    assert.equal(card.s.badge, n.method_s, `badge s ${n.kode}`);
    nav.getChildren(n.kode).forEach(visit);
  };
  const roots = nav.getRoots();
  assert.ok(roots.length > 0);
  assert.ok(roots.every((n) => n.level === "KELOMPOK"));
  roots.forEach(visit);
  assert.ok(seen.size >= roots.length);
});

// 12
test("format.js and drilldown.js stay free of imports, DOM, and Node-only APIs", () => {
  for (const file of ["pages/search/format.js", "pages/search/drilldown.js"]) {
    const src = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert.doesNotMatch(src, /^\s*import\s/m, `${file}: tidak boleh import`);
    assert.doesNotMatch(
      src,
      /\b(?:document|window)\.|\blocalStorage\b|\brequire\(/,
      `${file}: tidak boleh memakai DOM atau API Node`,
    );
  }
});
```

- [ ] **Step 2: Jalankan test, pastikan MERAH**

Run: `node --test tests/test_search_logic.test.js`
Expected: gagal (exit code bukan 0) dengan `ERR_MODULE_NOT_FOUND` yang menyebut `pages/search/format.js`. Simpan ekor output mentahnya untuk Bukti.

- [ ] **Step 3: Implementasikan `formatPageBadge` dan `formatCommodityCard` di `pages/search/format.js`**

Urutan aturan `formatPageBadge(row, side)` (urutan penting):
1. `side` selain `"lk"` dan `"s"` -> `throw new Error("side tidak dikenal: ...")`, sebelum membaca data apa pun.
2. Baca `hal_${side}_min`, `hal_${side}_max`, `method_${side}`. Jika `method === "none"` atau `min` atau `max` bernilai `null`/`undefined` -> kembalikan `{ label: "Tidak tercetak", badge: "none", badgeText: "Kosong", isRange: false, isEmpty: true }`.
3. Teks halaman = `min === max ? "${min}" : "${min}–${max}"` (en dash).
4. `exact` -> label `Hal. <teks>`, `badgeText` `Pasti`; `fallback_kelas` -> `Perkiraan Hal. <teks>`, `Rentang Kelas`; `derived` -> `Rentang Hal. <teks>`, `Rentang Kategori`. `isRange = min !== max`, `isEmpty = false`, `badge` = nilai `method`.
5. `method` lain yang berhalaman -> `throw new Error("method halaman tidak dikenal: ...")`.

`formatCommodityCard(row)`: `{ id: row.id ?? null, kode: row.kode ?? null, kode_kom: row.kode_kom, nama: row.nama, level: row.level ?? null, lk, s, hasAnyPage }` dengan `lk`/`s` dari `formatPageBadge`, `hasAnyPage = !lk.isEmpty || !s.isEmpty`. Fungsi tidak mengubah `row`.

- [ ] **Step 4: Implementasikan `createHierarchyNavigator` di `pages/search/drilldown.js`**

Satu traversal rekursif membangun `Map<kode, { node, trail }>` (`trail` = daftar node dari akar sampai node itu). `getRoots()` mengembalikan salinan `hierarchyDoc.items` dalam urutan dokumen (tanpa mengurutkan ulang). `getNode` mengembalikan node atau `null`; `getChildren` dan `getBreadcrumbs` mengembalikan array BARU (salinan), dan `[]` untuk kode yang tidak dikenal, `null`, `undefined`, maupun node `KELAS` (tanpa anak). Input `hierarchyDoc` tidak diubah.

- [ ] **Step 5: Jalankan test file, pastikan HIJAU**

Run: `node --test tests/test_search_logic.test.js`
Expected: `# tests 12`, `# pass 12`, `# fail 0`.

- [ ] **Step 6: Jalankan suite penuh**

Run (JS): `node --test`
Expected: `# fail 0` dan `# tests` = (jumlah sebelum task) + 12; baseline terverifikasi Reviewer pada T-011 adalah 83, jadi `# tests 95` / `# pass 95`. Jika baseline di tree Anda berbeda, selisihnya harus tepat 12 dan dicatat di Bukti.
Run (Python): `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py`
Expected: `Ran 30 tests` dan `OK`.

- [ ] **Step 7: Stage dan handoff (tanpa commit)**

Run: `git add pages/search/format.js pages/search/drilldown.js tests/test_search_logic.test.js`, lalu `git_status` untuk memastikan hanya tiga path itu yang ter-stage dan `js/`, `data/`, `sw.js` tidak berubah. Tulis handoff ke `.agents/inbox/reviewer.md` sesuai `.rules/protocol-inbox.md` (Bukti: `git_status` awal, ekor output mentah Step 2, 5, dan 6, ringkasan diff).

---

## Self-Review (dijalankan Planner sebelum handoff)

1. **Spec coverage:** `D-016` butir 1 (empat badge dan label) -> test 1; 7 komoditas tanpa halaman (`D-014`) -> test 5; `D-010` butir 4 dan 7 (kontrak node, `derived`/`none`, `KELAS` tanpa anak) -> test 8 dan 11; `D-013` butir 2 (halaman ganda) -> test 2 plus hasil audit "tidak terwakili: 0" di Review Focus 2. UI/DOM sengaja di luar task ini (T-009).
2. **Step scan:** tiap langkah kode memuat signature, file, dan nilai spec; tidak ada badan fungsi yang sudah ditentukan test.
3. **Konsistensi tipe:** `PageBadge`, `CommodityCard`, dan empat fungsi navigator sama di blok Interfaces, test, dan Step 3-4. `CommodityCard` menambah `id`, `kode`, `level` terhadap Task 3 lama; T-009 memakainya (`id` untuk `loadKualitas`, `kode` untuk `selectHierarchy`).
4. **Review Focus:** kelima baris terpetakan ke test 2-4, 6, 9-12.
5. **Proporsi:** 3 file, 12 test, satu task; plan ini sebagian besar berisi test (nilai spec persis), bukan badan fungsi.
