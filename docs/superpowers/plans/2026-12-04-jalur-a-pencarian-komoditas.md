# Jalur A (Pencarian & Drill-down Kode Komoditas PWA) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun aplikasi web PWA statis (Zero Build) untuk pencarian teks dan drill-down kode komoditas + letak halaman kuesioner `VPKRT27-LK` dan `VPKRT27-S` secara offline-first di GitHub Pages.

**Architecture:** Aplikasi memakai strategi hybrid loading: `data/hierarchy.json` (76,6 KB) dimuat instan saat aplikasi dibuka untuk drill-down `KELOMPOK` → `SUBKELOMPOK` → `KELAS`, sementara `data/master-komoditas.sqlite` (5,14 MB, FTS5 `trigram`) dimuat lazy di Web Worker memakai `@sqlite.org/sqlite-wasm` (`opfs-sahpool` tanpa COOP/COEP, dengan fallback `sqlite3_deserialize` in-memory). Sinkronisasi versi membandingkan `excel_sha256` sebelum mengunduh ulang DB, dan Service Worker meng-cache app shell serta aset CDN agar tetap berjalan offline. Kamera OCR/barcode (`js/scanner.js`) dan Validasi Kuesioner (`js/rules.js`, `pages/validate/`) berada di luar lingkup rencana ini dan disiapkan sebagai integrasi lanjutan.

**Tech Stack:** Native ES Modules (`<script type="module">`), HTML5 + CSS, Tailwind CSS + DaisyUI (CDN), `@sqlite.org/sqlite-wasm` (pinned CDN ESM), Web Worker (`opfs-sahpool` / `sqlite3_deserialize`), Cache API + Service Worker, Node.js `v22.20.0` built-in test runner (`node --test`, tanpa `package.json` / tanpa bundler).

**Spec:** [architecture.md](file:///p:/My%20Drive/!DIST/SPKRT/spkrt-toolkit/.memory/architecture.md), [decisions.md](file:///p:/My%20Drive/!DIST/SPKRT/spkrt-toolkit/.memory/decisions.md) (`D-001`, `D-004`, `D-008`, `D-010`, `D-013`, `D-014`, `D-016`), [audit_T-004.md](file:///p:/My%20Drive/!DIST/SPKRT/spkrt-toolkit/doc/review.ai/audit_T-004.md).

## Global Constraints

- **Zero Build (`D-001`, `architecture.md`):** Dilarang menambah bundler (Webpack/Vite/Rollup), transpiler, atau `npm install`; seluruh JS adalah ES module native dan test JS dijalankan dengan `node --test`.
- **Static only & GitHub Pages subpath:** Semua path aset lokal wajib relatif (`./data/...`, `./js/...`, `./pages/...`), tanpa path absolut `/` atau API server.
- **Offline-first & pin CDN (`D-016`):** Setelah kunjungan pertama berhasil, drill-down, pencarian SQLite, dan aset UI/CDN harus berjalan saat offline. CDN dipin ke `daisyui@5`, `@tailwindcss/browser@4`, dan `@sqlite.org/sqlite-wasm@3.46.1-build4` (`sqlite3.mjs` + `sqlite3.wasm`).
- **Kontrak SQLite & FTS5 (`D-010`, `D-013`, `D-016`):** Query `< 3` karakter TIDAK boleh memakai FTS5 `trigram`, melainkan `LIKE` (`nama_kual LIKE 'q%'` via `idx_kual_nama COLLATE NOCASE`, dan `nama`/`kode_kom` `LIKE` untuk `komoditas`); query `>= 3` karakter memecah kata per spasi dan menggabungkannya dengan `AND` memakai phrase quoting (`"tok1" AND "tok2"` dengan `"` di-escape menjadi `""`); input kode bertitik/spasi dinormalisasi (`01.11.001` → `0111001`).
- **Storage tunggal (`D-016`):** `opfs-sahpool` menjadi primary storage untuk biner DB di Web Worker; Cache API hanya menyimpan biner `.sqlite` saat `opfs-sahpool` tidak tersedia (`sqlite3_deserialize` fallback), menghindari duplikasi simpan 5,14 MB ganda.
- **Kontrak `hierarchy.json` & `meta` (`D-010`):** `hierarchy.json` berbentuk `{ schema_version, excel_sha256, build_utc, items }`; Sync Manager membandingkan `excel_sha256` sebelum mengunduh ulang `master-komoditas.sqlite`.
- **UI/UX Opsi A — Search-first (`D-016`):** Kotak cari (+ placeholder non-aktif Scan Kamera) menempel di atas; saat kosong tampil 12 kartu `KELOMPOK` dari `hierarchy.json`; hasil kualitas digabung ke komoditas induk (_"Cocok di kualitas: ..."_); tap kartu komoditas membuka modal variasi kualitas + tombol 1-tap **Salin kode**; `exact`, `fallback_kelas`, `derived`, dan `none` dibedakan jelas (termasuk 7 komoditas kosong `D-014`).
- **Data master read-only:** File di `doc/` dan `data/` tidak diubah oleh kode frontend.

## Review Focus

- **Simbol/tanda baca pada FTS5:** Istilah seperti `JASA PENITIPAN (JASTIP)` atau `77"` gagal dengan `fts5: syntax error` jika tidak di-escape sebagai frasa FTS5 — dipatok di Task 1 (`test_escapeFtsPhrase_and_special_chars`).
- **Query pendek `< 3` karakter:** Input seperti `"77"` atau `"01"` mengembalikan 0 hasil jika dikirim ke FTS5 `trigram` — dipatok di Task 1 (`test_short_query_routes_to_like_not_fts`).
- **Komoditas tanpa halaman & rentang `fallback_kelas`:** 7 komoditas dengan `method_lk='none'` + `method_s='none'` serta `fallback_kelas` lebar hingga 22 halaman tidak boleh tampil sebagai halaman pasti atau `null` — dipatok di Task 3 (`test_formatPageBadge_handles_none_fallback_and_derived`).
- **Sinkronisasi offline & hemat kuota 5,14 MB:** Saat `excel_sha256` lokal sama dengan `hierarchy.json`, `syncDatabase` tidak boleh mengunduh ulang `.sqlite`; saat jaringan mati, tetap memakai salinan lokal — dipatok di Task 2 (`test_sync_skips_download_when_sha_matches_and_falls_back_offline`).
- **Kompatibilitas GitHub Pages (tanpa COOP/COEP + subpath):** Worker memakai `opfs-sahpool` dengan fallback `sqlite3_deserialize`, seluruh path lokal relatif `./`, dan `sw.js` meng-cache aset shell + URL CDN yang dipin — dipatok di Task 1 (smoke check browser) dan Task 5 (`test_pwa_paths_are_relative_and_cdn_assets_precached`).

---

## File Structure

| File                                                                                                                                                                   | Tanggung jawab                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `js/db-queries.js`                                                                                                                                                     | Pure SQL builder & FTS5 phrase escaper untuk pencarian, drill-down `KOMODITAS`, detail `kualitas`, dan `meta` (tanpa DOM/Worker) |
| `js/db-worker.js`                                                                                                                                                      | Web Worker `@sqlite.org/sqlite-wasm` (`opfs-sahpool` primary + `sqlite3_deserialize` fallback) untuk eksekusi query offline      |
| `js/db.js`                                                                                                                                                             | Main-thread Promise RPC wrapper ke `js/db-worker.js`                                                                             |
| `js/sync.js`                                                                                                                                                           | Sync Manager: cache-first `hierarchy.json`, cek `excel_sha256`, unduh & simpan `master-komoditas.sqlite`, status sinkronisasi    |
| `pages/search/format.js`                                                                                                                                               | Formatter badge & label halaman (`exact`, `fallback_kelas`, `derived`, `none`) serta kartu hasil                                 |
| `pages/search/drilldown.js`                                                                                                                                            | Navigator pure-JS untuk tree bersarang `data/hierarchy.json` (`KELOMPOK` → `SUBKELOMPOK` → `KELAS`)                              |
| `pages/search/search.js`                                                                                                                                               | Controller & renderer DOM halaman pencarian + drill-down + detail kualitas                                                       |
| `js/app.js`                                                                                                                                                            | Entrypoint shell aplikasi: inisialisasi Sync Manager, DB lazy load, tab navigasi, registrasi `sw.js`                             |
| `index.html`, `css/app.css`                                                                                                                                            | Shell UI mobile-first (DaisyUI + Tailwind CDN), header status offline/sync, tab `Cari Kode` & placeholder `Validasi`             |
| `manifest.json`, `sw.js`, `assets/icon.svg`                                                                                                                            | Manifest PWA & Service Worker offline cache (app shell + CDN pinned + data)                                                      |
| `tests/test_db_queries.test.js`, `tests/test_sync.test.js`, `tests/test_search_logic.test.js`, `tests/test_search_controller.test.js`, `tests/test_pwa_assets.test.js` | Unit & integration test native `node --test`                                                                                     |

---

### Task 1 (`T-006`): DB Query Builder, FTS5 Escaping, dan SQLite WASM Worker

**Files:**

- Create: `js/db-queries.js`
- Create: `js/db-worker.js`
- Create: `js/db.js`
- Test: `tests/test_db_queries.test.js`

**Interfaces:**

- Consumes: skema `data/master-komoditas.sqlite` (`komoditas`, `kualitas`, `meta`, `komoditas_fts`, `kualitas_fts`, `idx_kual_nama`) sesuai `D-010`.
- Produces:
  - `js/db-queries.js`: `escapeFtsPhrase(term)`, `normalizeCodeQuery(rawTerm)`, `buildFtsAndMatch(rawTerm)`, `buildKomoditasSearchQuery(rawTerm, limit = 50)`, `buildKualitasSearchQuery(rawTerm, limit = 50)`, `buildDrilldownKomoditasQuery(kodeKl)`, `buildKomoditasDetailQuery(komoditasId)`, `buildMetaQuery()`.
  - `js/db.js`: `createDbClient({ workerUrl = "./js/db-worker.js" } = {})` → `{ init(bufferProvider), isReady(), search(rawTerm, limit), listByKelas(kodeKl), getKualitas(komoditasId), getMeta(), reload(arrayBuffer), close() }`.

- [ ] **Step 1: Write failing tests in `tests/test_db_queries.test.js`**

```javascript
import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDrilldownKomoditasQuery,
  buildKomoditasDetailQuery,
  buildKomoditasSearchQuery,
  buildKualitasSearchQuery,
  escapeFtsPhrase,
} from "../js/db-queries.js";

test("escapeFtsPhrase quotes punctuation and escapes internal double quotes", () => {
  assert.equal(
    escapeFtsPhrase('JASTIP (BARANG) "118"'),
    '"JASTIP (BARANG) ""118"""',
  );
  assert.throws(() => escapeFtsPhrase("   "), /kosong/i);
});

test("short queries (< 3 chars) route to LIKE instead of trigram FTS5", () => {
  const komShort = buildKomoditasSearchQuery("01");
  assert.equal(komShort.mode, "like");
  assert.doesNotMatch(komShort.sql, /komoditas_fts/);
  assert.deepEqual(komShort.params, ["01%", "%01%", 50]);

  const kualShort = buildKualitasSearchQuery("77");
  assert.equal(kualShort.mode, "like");
  assert.doesNotMatch(kualShort.sql, /kualitas_fts/);
  assert.deepEqual(kualShort.params, ["77%", 50]);
});

test("queries >= 3 chars use trigram FTS5 with phrase escaping", () => {
  const komFts = buildKomoditasSearchQuery("beras (lokal)");
  assert.equal(komFts.mode, "fts");
  assert.match(komFts.sql, /komoditas_fts MATCH \?/);
  assert.deepEqual(komFts.params, ['"beras (lokal)"', 50]);

  const kualFts = buildKualitasSearchQuery("118 SUPER");
  assert.equal(kualFts.mode, "fts");
  assert.match(kualFts.sql, /kualitas_fts MATCH \?/);
  assert.deepEqual(kualFts.params, ['"118 SUPER"', 50]);
});

test("drilldown and detail queries filter by KOMODITAS level and komoditas_id", () => {
  const q1 = buildDrilldownKomoditasQuery("0111");
  assert.match(q1.sql, /level = 'KOMODITAS'/);
  assert.deepEqual(q1.params, ["0111"]);

  const q2 = buildKomoditasDetailQuery(42);
  assert.match(q2.sql, /FROM kualitas WHERE komoditas_id = \?/);
  assert.deepEqual(q2.params, [42]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/test_db_queries.test.js`
Expected: FAIL (`Cannot find module '../js/db-queries.js'`).

- [ ] **Step 3: Implement `js/db-queries.js`**

Ekspor seluruh fungsi builder SQL pure:

- `escapeFtsPhrase(term)`: trim `term`; lempar `Error("Kata kunci kosong")` jika panjang `0`; kembalikan `"` + `trimmed.replaceAll('"', '""')` + `"`.
- `normalizeCodeQuery(rawTerm)`: jika setelah menghapus spasi dan titik (`rawTerm.replace(/[\s.]+/g, "")`) hanya berisi digit, kembalikan string digit tersebut (mis. `"01.11.001"` → `"0111001"`); jika bukan digit murni, kembalikan `null`.
- `buildFtsAndMatch(rawTerm)`: pecah `rawTerm.trim()` dengan `\s+`; ambil token dengan panjang `>= 3`, bungkus tiap token dengan `escapeFtsPhrase`, lalu gabungkan dengan `" AND "` (mis. `"beras lokal"` → `"\"beras\" AND \"lokal\""`).
- `buildKomoditasSearchQuery(rawTerm, limit = 50)`:
  - Cek `normalizeCodeQuery(rawTerm)` lebih dulu jika berupa digit: bila panjang `>= 3` dan tanpa token teks lain, tetap cocokkan FTS5 atau `kode_kom LIKE ?` (`${code}%`) sesuai panjang; untuk teks umum `< 3` karakter, `mode: "like"`, `WHERE level = 'KOMODITAS' AND (kode_kom LIKE ? OR nama LIKE ? COLLATE NOCASE) ORDER BY kode_kom LIMIT ?`, `params: [`${trimmed}%`, `%${trimmed}%`, limit]`.
  - Jika ada token `>= 3` karakter: `mode: "fts"`, `JOIN komoditas_fts f ON k.id = f.rowid WHERE k.level = 'KOMODITAS' AND komoditas_fts MATCH ? ORDER BY bm25(komoditas_fts), k.kode_kom LIMIT ?`, `params: [buildFtsAndMatch(trimmed), limit]`.
- `buildKualitasSearchQuery(rawTerm, limit = 50)`:
  - Jika `< 3` karakter (atau semua token `< 3` char): `mode: "like"`, `FROM kualitas q JOIN komoditas k ON k.id = q.komoditas_id WHERE q.nama_kual LIKE ? ORDER BY k.kode_kom, q.id LIMIT ?`, `params: [`${trimmed}%`, limit]` (memakai `idx_kual_nama COLLATE NOCASE`).
  - Jika ada token `>= 3` karakter: `mode: "fts"`, `FROM kualitas_fts f JOIN kualitas q ON q.id = f.rowid JOIN komoditas k ON k.id = q.komoditas_id WHERE kualitas_fts MATCH ? ORDER BY bm25(kualitas_fts), k.kode_kom LIMIT ?`, `params: [buildFtsAndMatch(trimmed), limit]`.
- `buildDrilldownKomoditasQuery(kodeKl)` & `buildKomoditasDetailQuery(komoditasId)` & `buildMetaQuery()`.

- [ ] **Step 4: Run `tests/test_db_queries.test.js` to verify pass**

Run: `node --test tests/test_db_queries.test.js`
Expected: `4/4` pass.

- [ ] **Step 5: Implement `js/db-worker.js` and `js/db.js`, plus RPC unit test**

- Pin `@sqlite.org/sqlite-wasm@3.46.1-build4`: impor `https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/sqlite3.mjs` dengan `locateFile: (file) => \`https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/\${file}\``.
- `js/db-worker.js`:
  - Handler pesan `{ id, type, payload }`:
    - `init`: muat `sqlite3InitModule()`; coba `installOpfsSAHPoolVfs()` dulu (cek apakah DB `/master-komoditas.sqlite` sudah ada & punya `meta.excel_sha256` yang diharapkan atau impor buffer dari `payload.buffer` via `poolUtil.importDb('/master-komoditas.sqlite', uint8)`). Jika `installOpfsSAHPoolVfs` gagal (mis. tab ganda / private browsing), fallback ke `new sqlite3.oo1.DB()` + `sqlite3_deserialize(..., SQLITE_DESERIALIZE_FREEONCLOSE)`. Kembalikan `{ backend, meta }`.
    - `query`: jalankan `{ sql, params }` dengan `rowMode: 'object'`, kembalikan `rows`.
    - `reload`: impor ulang `ArrayBuffer` baru dan tutup koneksi lama.
- `js/db.js`:
  - `createDbClient({ workerFactory } = {})` (default membuat `new Worker("./js/db-worker.js", { type: "module" })`; parameter `workerFactory` memudahkan unit test RPC di Node tanpa browser).
  - Deduplikasi `init()` yang dipanggil bersamaan (single in-flight promise) agar lazy load hanya berjalan sekali.
  - `search(rawTerm, limit = 50)` memanggil `buildKomoditasSearchQuery` + `buildKualitasSearchQuery` dan mengelompokkan hasil `kualitas` berdasarkan `komoditas_id`.
- Tambah test RPC di `tests/test_db_queries.test.js` memakai mock worker untuk memverifikasi `init()` single-flight dan `search()` menolak string kosong tanpa memanggil worker.

- [ ] **Step 6: Verify tests & live browser spike**

1. Run: `node --test tests/test_db_queries.test.js` → Expected: ALL pass.
2. Smoke test browser (simulasi GitHub Pages tanpa header COOP/COEP): jalankan `python -m http.server 8080` dan cek lewat console bahwa `@sqlite.org/sqlite-wasm` berhasil init (`opfs-sahpool` atau fallback `memory`) dan query FTS5 `trigram` pada `data/master-komoditas.sqlite` berjalan.

- [ ] **Step 7: Commit**

```bash
git add js/db-queries.js js/db-worker.js js/db.js tests/test_db_queries.test.js
git commit -m "feat(jalur-a): add SQLite WASM worker, query builder, and FTS5 tests"
```

---

### Task 2 (`T-007`): Sync Manager & Offline Version Cache (`js/sync.js`)

**Files:**

- Create: `js/sync.js`
- Test: `tests/test_sync.test.js`

**Interfaces:**

- Consumes: `DbClient` (`reload`, `getMeta`) dari Task 1; `data/hierarchy.json` & `data/master-komoditas.sqlite`.
- Produces:
  - `createSyncManager({ hierarchyUrl = "./data/hierarchy.json", dbUrl = "./data/master-komoditas.sqlite", cacheName = "spkrt-data-v1", fetchImpl, cacheStorage, storage } = {})`
  - Methods: `loadHierarchy()`, `syncDatabase(dbClient, { force = false, onProgress } = {})`, `getStatus()`.

- [ ] **Step 1: Write failing tests in `tests/test_sync.test.js`**

```javascript
import assert from "node:assert/strict";
import test from "node:test";
import { createSyncManager } from "../js/sync.js";

function makeMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
  };
}

function makeMemoryCache() {
  const store = new Map();
  return {
    async open() {
      return {
        async match(url) {
          return store.get(url) ?? undefined;
        },
        async put(url, res) {
          store.set(url, res.clone());
        },
      };
    },
  };
}

test("loadHierarchy returns cached data immediately and updates version state", async () => {
  const hier = {
    schema_version: "1",
    excel_sha256: "abc",
    build_utc: "2026-12-03T00:00:00Z",
    items: [],
  };
  const cacheStorage = makeMemoryCache();
  const c = await cacheStorage.open("spkrt-data-v1");
  await c.put("./data/hierarchy.json", new Response(JSON.stringify(hier)));

  let fetchCalls = 0;
  const sync = createSyncManager({
    cacheStorage,
    storage: makeMemoryStorage(),
    fetchImpl: async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify(hier));
    },
  });

  const res = await sync.loadHierarchy();
  assert.equal(res.source, "cache");
  assert.equal(res.data.excel_sha256, "abc");
  assert.equal(sync.getStatus().excelSha256, "abc");
  assert.ok(fetchCalls <= 1);
});

test("syncDatabase skips 5MB download when local excel_sha256 matches hierarchy", async () => {
  const hier = {
    schema_version: "1",
    excel_sha256: "sha-same",
    build_utc: "2026-12-03T00:00:00Z",
    items: [],
  };
  const cacheStorage = makeMemoryCache();
  const c = await cacheStorage.open("spkrt-data-v1");
  await c.put("./data/hierarchy.json", new Response(JSON.stringify(hier)));
  await c.put(
    "./data/master-komoditas.sqlite",
    new Response(new Uint8Array([1, 2, 3])),
  );

  const storage = makeMemoryStorage();
  storage.setItem("spkrt_db_excel_sha256", "sha-same");

  let dbFetchCount = 0;
  const sync = createSyncManager({
    cacheStorage,
    storage,
    fetchImpl: async (url) => {
      if (url.includes("master-komoditas.sqlite")) dbFetchCount += 1;
      return new Response(JSON.stringify(hier));
    },
  });

  const fakeDb = {
    async init(bufProvider) {
      return { backend: "memory", meta: { excel_sha256: "sha-same" } };
    },
    async getMeta() {
      return { excel_sha256: "sha-same" };
    },
    async reload() {},
  };

  const out = await sync.syncDatabase(fakeDb);
  assert.equal(out.updated, false);
  assert.equal(dbFetchCount, 0);
});

test("syncDatabase falls back gracefully when offline and local DB exists", async () => {
  const cacheStorage = makeMemoryCache();
  const c = await cacheStorage.open("spkrt-data-v1");
  await c.put(
    "./data/master-komoditas.sqlite",
    new Response(new Uint8Array([9, 8, 7])),
  );

  const sync = createSyncManager({
    cacheStorage,
    storage: makeMemoryStorage(),
    fetchImpl: async () => {
      throw new TypeError("Failed to fetch");
    },
  });

  let loadedLen = 0;
  const fakeDb = {
    async init(bufProvider) {
      const buf = await bufProvider();
      loadedLen = buf.byteLength;
      return { backend: "memory", meta: { excel_sha256: "sha-local" } };
    },
  };

  const out = await sync.syncDatabase(fakeDb);
  assert.equal(out.source, "cache");
  assert.equal(loadedLen, 3);
  assert.equal(sync.getStatus().state, "offline-fallback");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/test_sync.test.js`
Expected: FAIL (`Cannot find module '../js/sync.js'`).

- [ ] **Step 3: Implement `js/sync.js`**

- `loadHierarchy()`:
  - Cek `cacheStorage.open(cacheName)` untuk `hierarchyUrl`. Jika ada di cache, langsung kembalikan `{ data, source: "cache", stale: false }` dan perbarui status `excelSha256` + `buildUtc`. Jika tidak ada di cache, `fetchImpl(hierarchyUrl)`, validasi `Array.isArray(data.items)`, simpan ke cache, kembalikan `{ data, source: "network", stale: false }`.
- `syncDatabase(dbClient, { force = false, onProgress } = {})`:
  - Ambil `remoteMeta` dari `hierarchy.json` (jika online; jika fetch gagal, tangani sebagai offline fallback tanpa melempar error bila salinan DB lokal/cache sudah ada).
  - Inisialisasi `dbClient.init(bufferProvider)` di mana `bufferProvider` mengambil `ArrayBuffer` dari Cache API bila ada, atau mengunduh `dbUrl` (dengan streaming progress bila `Content-Length` tersedia) dan menyimpannya ke Cache API hanya jika `res.ok` (atomic cache put).
  - Jika DB lokal sudah ada tetapi `remoteSha && localSha !== remoteSha` (atau `force === true`), unduh `dbUrl` baru, simpan ke Cache API, panggil `dbClient.reload(newBuffer)`, dan catat `spkrt_db_excel_sha256` di `storage`.
- `getStatus()`: kembalikan salinan state `{ state, excelSha256, buildUtc, error }`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/test_sync.test.js`
Expected: `3/3` pass.

- [ ] **Step 5: Commit**

```bash
git add js/sync.js tests/test_sync.test.js
git commit -m "feat(jalur-a): add SyncManager with sha256 check and offline fallback"
```

---

### Task 3 (`T-008`): Formatter Halaman & Navigator Drill-down Hierarki

**Files:**

- Create: `pages/search/format.js`
- Create: `pages/search/drilldown.js`
- Test: `tests/test_search_logic.test.js`

**Interfaces:**

- Consumes: `HierarchyNode` & `KomoditasRow` dari `D-010`.
- Produces:
  - `pages/search/format.js`: `formatPageBadge(row, side)`, `formatCommodityCard(row)`.
  - `pages/search/drilldown.js`: `createHierarchyNavigator(hierarchyDoc)` → `{ getRoots(), getNode(kode), getChildren(kode), getBreadcrumbs(kode) }`.

- [ ] **Step 1: Write failing tests in `tests/test_search_logic.test.js`**

```javascript
import assert from "node:assert/strict";
import test from "node:test";
import {
  formatCommodityCard,
  formatPageBadge,
} from "../pages/search/format.js";
import { createHierarchyNavigator } from "../pages/search/drilldown.js";

test("formatPageBadge distinguishes exact, fallback_kelas, derived, and none", () => {
  assert.deepEqual(
    formatPageBadge({ hal_lk_min: 2, hal_lk_max: 2, method_lk: "exact" }, "lk"),
    {
      label: "Hal. 2",
      badge: "exact",
      badgeText: "Pasti",
      isRange: false,
      isEmpty: false,
    },
  );
  assert.deepEqual(
    formatPageBadge(
      { hal_lk_min: 10, hal_lk_max: 32, method_lk: "fallback_kelas" },
      "lk",
    ),
    {
      label: "Perkiraan Hal. 10–32",
      badge: "fallback_kelas",
      badgeText: "Rentang Kelas",
      isRange: true,
      isEmpty: false,
    },
  );
  assert.deepEqual(
    formatPageBadge({ hal_s_min: 5, hal_s_max: 19, method_s: "derived" }, "s"),
    {
      label: "Rentang Hal. 5–19",
      badge: "derived",
      badgeText: "Rentang Kategori",
      isRange: true,
      isEmpty: false,
    },
  );
  assert.deepEqual(
    formatPageBadge(
      { hal_lk_min: null, hal_lk_max: null, method_lk: "none" },
      "lk",
    ),
    {
      label: "Tidak tercetak",
      badge: "none",
      badgeText: "Kosong",
      isRange: false,
      isEmpty: true,
    },
  );
});

test("formatCommodityCard flags hasAnyPage false when both LK and S are none", () => {
  const card = formatCommodityCard({
    kode_kom: "0139001",
    nama: "ARAK",
    hal_lk_min: null,
    hal_lk_max: null,
    method_lk: "none",
    hal_s_min: null,
    hal_s_max: null,
    method_s: "none",
  });
  assert.equal(card.hasAnyPage, false);
  assert.equal(card.lk.isEmpty, true);
  assert.equal(card.s.isEmpty, true);
});

test("createHierarchyNavigator resolves roots, children, and breadcrumbs", () => {
  const nav = createHierarchyNavigator({
    items: [
      {
        kode: "01",
        kode_kom: "0100000",
        nama: "MAKANAN",
        level: "KELOMPOK",
        children: [
          {
            kode: "011",
            kode_kom: "0110000",
            nama: "PADI",
            level: "SUBKELOMPOK",
            children: [
              {
                kode: "0111",
                kode_kom: "0111000",
                nama: "BERAS",
                level: "KELAS",
                children: [],
              },
            ],
          },
        ],
      },
    ],
  });

  assert.equal(nav.getRoots().length, 1);
  assert.equal(nav.getChildren("01")[0].kode, "011");
  assert.deepEqual(
    nav.getBreadcrumbs("0111").map((n) => n.kode),
    ["01", "011", "0111"],
  );
  assert.equal(nav.getNode("9999"), null);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/test_search_logic.test.js`
Expected: FAIL (`Cannot find module '../pages/search/format.js'`).

- [ ] **Step 3: Implement `pages/search/format.js` and `pages/search/drilldown.js`**

- `pages/search/format.js`:
  - `formatPageBadge(row, side)`: baca `hal_${side}_min`, `hal_${side}_max`, `method_${side}`. Jika `method === "none"` atau `min == null`, kembalikan `{ label: "Tidak tercetak", badge: "none", badgeText: "Kosong", isRange: false, isEmpty: true }`. Format rentang `min === max ? `${min}` : `${min}–${max}``; bedakan `exact` (`Hal. ...`, `"Pasti"`), `fallback_kelas` (`Perkiraan Hal. ...`, `"Rentang Kelas"`), dan `derived` (`Rentang Hal. ...`, `"Rentang Kategori"`).
  - `formatCommodityCard(row)`: bangun `{ kode_kom, nama, lk, s, hasAnyPage: !lk.isEmpty || !s.isEmpty }`.
- `pages/search/drilldown.js`:
  - `createHierarchyNavigator(hierarchyDoc)`: indeks semua node ke `Map<kode, { node, trail }>` dalam satu traversal sehingga `getNode`, `getChildren`, dan `getBreadcrumbs` berjalan $O(1)$.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/test_search_logic.test.js`
Expected: `3/3` pass.

- [ ] **Step 5: Commit**

```bash
git add pages/search/format.js pages/search/drilldown.js tests/test_search_logic.test.js
git commit -m "feat(jalur-a): add page range formatters and hierarchy navigator"
```

---

### Task 4 (`T-009`): Controller & Halaman Pencarian + Drill-down (`pages/search/search.js`)

**Files:**

- Create: `pages/search/search.js`
- Test: `tests/test_search_controller.test.js`

**Interfaces:**

- Consumes: `DbClient` (Task 1), `SyncManager` (Task 2), `formatCommodityCard` / `formatPageBadge` & `createHierarchyNavigator` (Task 3).
- Produces:
  - `createSearchController({ syncManager, dbClient })` → `{ bootstrap(), selectHierarchy(kode | null), searchQuery(text), loadKualitas(komoditasId), getState(), subscribe(listener) }`
  - `mountSearchPage(container, { syncManager, dbClient })` → `{ destroy() }`.

- [ ] **Step 1: Write failing tests in `tests/test_search_controller.test.js`**

```javascript
import assert from "node:assert/strict";
import test from "node:test";
import { createSearchController } from "../pages/search/search.js";

test("bootstrap loads hierarchy immediately before DB finishes syncing", async () => {
  let resolveDb;
  const dbReadyPromise = new Promise((r) => {
    resolveDb = r;
  });
  const syncManager = {
    async loadHierarchy() {
      return {
        source: "cache",
        data: {
          items: [
            {
              kode: "01",
              kode_kom: "0100000",
              nama: "MAKANAN",
              level: "KELOMPOK",
              hal_lk_min: 2,
              hal_lk_max: 88,
              method_lk: "derived",
              hal_s_min: null,
              hal_s_max: null,
              method_s: "none",
              children: [
                {
                  kode: "011",
                  kode_kom: "0110000",
                  nama: "PADI",
                  level: "SUBKELOMPOK",
                  children: [],
                },
              ],
            },
          ],
        },
      };
    },
    async syncDatabase() {
      return dbReadyPromise;
    },
    getStatus() {
      return { state: "ready" };
    },
  };
  const dbClient = {
    isReady: () => false,
    async listByKelas() {
      return [];
    },
  };

  const ctrl = createSearchController({ syncManager, dbClient });
  await ctrl.bootstrap();

  assert.equal(ctrl.getState().hierarchyNodes.length, 1);
  assert.equal(ctrl.getState().dbReady, false);

  resolveDb({ updated: false, source: "cache" });
  await Promise.resolve();
});

test("selecting KELAS fetches KOMODITAS from dbClient", async () => {
  const syncManager = {
    async loadHierarchy() {
      return {
        source: "cache",
        data: {
          items: [
            {
              kode: "01",
              kode_kom: "0100000",
              nama: "MAKANAN",
              level: "KELOMPOK",
              children: [
                {
                  kode: "011",
                  kode_kom: "0110000",
                  nama: "PADI",
                  level: "SUBKELOMPOK",
                  children: [
                    {
                      kode: "0111",
                      kode_kom: "0111000",
                      nama: "BERAS",
                      level: "KELAS",
                      children: [],
                    },
                  ],
                },
              ],
            },
          ],
        },
      };
    },
    async syncDatabase() {
      return { updated: false };
    },
    getStatus() {
      return { state: "ready" };
    },
  };
  let queriedKl = null;
  const dbClient = {
    isReady: () => true,
    async listByKelas(kl) {
      queriedKl = kl;
      return [
        {
          id: 10,
          kode_kom: "0111001",
          nama: "BERAS LOKAL",
          hal_lk_min: 2,
          hal_lk_max: 2,
          method_lk: "exact",
          hal_s_min: null,
          hal_s_max: null,
          method_s: "none",
        },
      ];
    },
  };

  const ctrl = createSearchController({ syncManager, dbClient });
  await ctrl.bootstrap();
  await ctrl.selectHierarchy("0111");

  assert.equal(queriedKl, "0111");
  assert.equal(ctrl.getState().komoditasItems[0].kode_kom, "0111001");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/test_search_controller.test.js`
Expected: FAIL (`Cannot find module '../pages/search/search.js'`).

- [ ] **Step 3: Implement `pages/search/search.js`**

- `createSearchController({ syncManager, dbClient })`:
  - `bootstrap()`: panggil `syncManager.loadHierarchy()`, inisialisasi `navigator = createHierarchyNavigator(data)`, set `hierarchyNodes = navigator.getRoots()`, lalu picu `syncManager.syncDatabase(dbClient)` secara non-blocking (`void ... .then(...)`) dan update `dbReady: true` saat selesai.
  - `selectHierarchy(kode)`: jika `kode` level `KELAS`, tunggu DB siap bila belum lalu panggil `dbClient.listByKelas(kode)`; untuk `KELOMPOK`/`SUBKELOMPOK`/`null`, tampilkan anak dari `navigator.getChildren(kode)` tanpa menunggu SQLite.
  - `searchQuery(text)`: jika `text.trim() === ""`, kembali ke mode drill-down; jika non-kosong, tunggu DB siap lalu panggil `dbClient.search(text)` dan simpan ke `searchResults`.
  - `loadKualitas(komoditasId)`: panggil `dbClient.getKualitas(komoditasId)` dengan cache map per sesi.
- `mountSearchPage(container, { syncManager, dbClient })`:
  - Tata letak **Opsi A (Search-first)** memakai komponen DaisyUI 5 (`input`, `btn`, `badge`, `card`, `modal`, `progress`): kotak pencarian + tombol placeholder disabled `"Scan Kamera (segera hadir)"` menempel di atas; saat kotak cari kosong tampil 12 kartu `KELOMPOK` dari `hierarchy.json`; saat user mengetik (debounce 200 ms), hasil pencarian menggantikan daftar kategori.
  - Hasil `kualitas` yang cocok digabung ke kartu komoditas induknya dengan label _"Cocok di kualitas: ..."_; tap kartu komoditas membuka modal variasi kualitas (bisa difilter lokal) + tombol 1-tap **Salin kode** (clipboard + toast).
  - Badge warna jelas untuk status halaman: `badge-success` (`exact` / `Pasti`), `badge-warning` (`fallback_kelas` / `Rentang Kelas`), `badge-ghost` (`derived` / `Rentang Kategori` & `none` / `Tidak tercetak`).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/test_search_controller.test.js`
Expected: `2/2` pass.

- [ ] **Step 5: Commit**

```bash
git add pages/search/search.js tests/test_search_controller.test.js
git commit -m "feat(jalur-a): add search and drilldown controller and UI view"
```

---

### Task 5 (`T-010`): PWA Shell, Service Worker, Integrasi App, dan Verifikasi Offline

**Files:**

- Create: `index.html`
- Create: `css/app.css`
- Create: `js/app.js`
- Create: `manifest.json`
- Create: `sw.js`
- Create: `assets/icon.svg`
- Test: `tests/test_pwa_assets.test.js`

**Interfaces:**

- Consumes: `createDbClient` (`js/db.js`), `createSyncManager` (`js/sync.js`), `mountSearchPage` (`pages/search/search.js`).
- Produces: aplikasi PWA lengkap yang dapat dibuka dari root `./` (GitHub Pages compatible) dan bekerja offline.

- [ ] **Step 1: Write failing tests in `tests/test_pwa_assets.test.js`**

```javascript
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");

test("manifest.json uses relative start_url and standalone display", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"),
  );
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);
  for (const icon of manifest.icons) {
    assert.ok(
      !icon.src.startsWith("/"),
      `Icon path must be relative: ${icon.src}`,
    );
    assert.ok(
      fs.existsSync(path.join(ROOT, icon.src)),
      `Missing icon: ${icon.src}`,
    );
  }
});

test("sw.js precache list contains all app shell files and pinned CDN assets without root-relative paths", () => {
  const swText = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const required = [
    "./",
    "./index.html",
    "./css/app.css",
    "./js/app.js",
    "./js/db.js",
    "./js/db-worker.js",
    "./js/db-queries.js",
    "./js/sync.js",
    "./pages/search/search.js",
    "./pages/search/format.js",
    "./pages/search/drilldown.js",
  ];
  for (const asset of required) {
    assert.ok(
      swText.includes(`"${asset}"`) || swText.includes(`'${asset}'`),
      `sw.js missing precache entry: ${asset}`,
    );
    assert.ok(
      asset === "./" || fs.existsSync(path.join(ROOT, asset)),
      `Missing asset on disk: ${asset}`,
    );
  }
  assert.match(
    swText,
    /https:\/\/cdn\.jsdelivr\.net\/npm\/@sqlite\.org\/sqlite-wasm@3\.46\.1-build4\/sqlite-wasm\/jswasm\/sqlite3\.mjs/,
  );
  assert.match(
    swText,
    /https:\/\/cdn\.jsdelivr\.net\/npm\/@sqlite\.org\/sqlite-wasm@3\.46\.1-build4\/sqlite-wasm\/jswasm\/sqlite3\.wasm/,
  );
});

test("index.html uses relative paths and includes DaisyUI CDN + app.js module", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(html, /href="\.\/manifest\.json"/);
  assert.match(html, /src="\.\/js\/app\.js"/);
  assert.doesNotMatch(html, /(href|src)="\/[^/]/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/test_pwa_assets.test.js`
Expected: FAIL (`ENOENT: no such file or directory, open '.../manifest.json'`).

- [ ] **Step 3: Implement `assets/icon.svg`, `manifest.json`, `css/app.css`, `index.html`, `js/app.js`, and `sw.js`**

- `assets/icon.svg`: ikon SVG sederhana bertuliskan `SPKRT` (ukuran ringan, tidak butuh aset biner tambahan).
- `manifest.json`: `name: "SPKRT Toolkit"`, `short_name: "SPKRT"`, `start_url: "./"`, `scope: "./"`, `display: "standalone"`, ikon `./assets/icon.svg`.
- `index.html` + `css/app.css`: load DaisyUI 5 + Tailwind 4 resmi (`https://cdn.jsdelivr.net/npm/daisyui@5` dan `https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4`), header status sinkronisasi + `progress` unduh DB, tab `Cari Kode` (aktif) dan `Validasi` (menampilkan info akan hadir di Jalur B), mount container `#app-search`, `<script type="module" src="./js/app.js">`.
- `js/app.js`: inisialisasi `createSyncManager()` + `createDbClient()`, jalankan `mountSearchPage(...)`, tampilkan status sync & tombol manual "Cek Pembaruan", daftarkan `navigator.serviceWorker?.register("./sw.js")`.
- `sw.js`:
  - `PRECACHE_ASSETS` memuat seluruh file app shell lokal (`./`, `./index.html`, `./css/app.css`, `./js/...`, `./pages/search/...`, `./manifest.json`, `./assets/icon.svg`) dan URL CDN yang sama persis dengan `index.html` dan `js/db-worker.js` (`daisyui@5`, `@tailwindcss/browser@4`, `@sqlite.org/sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/sqlite3.mjs` & `sqlite3.wasm`).
  - Strategi fetch: cache-first untuk app shell & CDN pinned; network-first dengan fallback cache untuk `./data/hierarchy.json`; untuk `./data/master-komoditas.sqlite`, biarkan Cache API yang dikelola `SyncManager` / `fetch` tetap tersaji saat offline.

- [ ] **Step 4: Run full JS & Python test suites**

1. Run: `node --test tests/*.test.js` → Expected: seluruh test JS lulus (0 fail).
2. Run: `"C:\DevTools\WinPython\python\python.exe" -B -m unittest discover -s tests -p "test_*.py" -v` → Expected: `Ran 30 tests` / `OK` (regresi pipeline Python tetap aman).

- [ ] **Step 5: Local HTTP & Offline PWA smoke check**

1. Jalankan static server lokal: `"C:\DevTools\WinPython\python\python.exe" -m http.server 8080`.
2. Buka `http://localhost:8080/` di Chrome/Edge:
   - Pastikan drill-down `KELOMPOK` → `SUBKELOMPOK` → `KELAS` muncul instan sebelum DB selesai dimuat.
   - Uji pencarian `"beras"`, `"118 SUPER"`, `"77"`, dan `"JASTIP (BARANG)"` (atau nama bertanda kurung).
   - Aktifkan mode **Offline** di DevTools Network, reload halaman, dan ulangi pencarian + drill-down untuk membuktikan offline-first berjalan.

- [ ] **Step 6: Commit**

```bash
git add index.html css/app.css js/app.js manifest.json sw.js assets/icon.svg tests/test_pwa_assets.test.js
git commit -m "feat(jalur-a): add PWA shell, service worker offline cache, and asset tests"
```

---

## Self-Review Checklist (Executed Before Handoff)

1. **Spec coverage:** `D-001` (Zero Build, GitHub Pages) ✓; `D-004` (`@sqlite.org/sqlite-wasm`, hybrid loading `hierarchy.json` + lazy SQLite) ✓; `D-008`/`D-010` (`< 3` chars `LIKE` via `idx_kual_nama`, FTS5 `trigram`, key `meta`, `hierarchy.json` nested tree) ✓; `D-013` (phrase escaping FTS5) ✓; `D-014` (pembedaan visual `exact` vs `fallback_kelas` vs `derived` vs `none`, penanganan 7 komoditas kosong) ✓.
2. **Step scan & proportion:** Setiap task memiliki test gagal, implementasi dengan signature eksplisit, verifikasi command, dan commit terpisah; tidak ada `"TBD"` atau duplikasi kode antar-task.
3. **Type & signature consistency:** `createDbClient`, `createSyncManager`, `createHierarchyNavigator`, `formatPageBadge`, `formatCommodityCard`, dan `createSearchController` konsisten di seluruh `Interfaces`, test, dan deskripsi implementasi.
4. **Review Focus:** Kelima failure mode (tanda baca FTS5, query `< 3` char, komoditas tanpa halaman/`fallback_kelas`, sync hemat kuota/offline, dan GitHub Pages tanpa COOP/COEP + subpath) semuanya dipetakan ke test dan langkah verifikasi spesifik.
