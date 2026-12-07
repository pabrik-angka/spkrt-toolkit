# Sync Manager (T-007) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Alur proyek ini:** eksekusi lewat handoff `.agents/inbox/coder.md` (Coder mengerjakan dan men-stage, Reviewer memverifikasi dan satu-satunya yang commit). Langkah "Commit" pada template diganti "stage + handoff".

**Goal:** Membangun `js/sync.js`: membuka DB master lokal secepat mungkin (tanpa menunggu jaringan), lalu memeriksa `excel_sha256` jarak jauh dan memperbarui DB secara aman, dengan progress unduh dan fallback offline.

**Architecture:** Sync Manager dibangun murni dengan dependensi yang disuntik (`fetchImpl`, `cacheStorage`, `dbClient` dari T-006), sehingga seluruh logika diuji di Node dengan fake. Versi DB lokal dibaca dari tabel `meta` di dalam DB itu sendiri (bukan `localStorage`). Cache API hanya dipakai untuk `hierarchy.json` dan, hanya saat backend DB `memory`, untuk biner `.sqlite` (aturan satu salinan, D-016 butir 2c). Perilaku nyata Cache API + OPFS + worker dibuktikan oleh satu skenario `webcheck run`.

**Tech Stack:** ES Module native, Cache API, `fetch` + `ReadableStream`, `AbortSignal.timeout`, `node --test` (Node v22), `node tools/webcheck.mjs run` untuk skenario browser. Tanpa dependensi baru.

**Spec:** Bagian "Keputusan Desain" di bawah (akan dicatat sebagai `D-018` setelah disetujui user), `.memory/decisions.md` (`D-004`, `D-010`, `D-016`), `.memory/architecture.md`, dan Task 2 pada `docs/superpowers/plans/2026-12-04-jalur-a-pencarian-komoditas.md` (digantikan oleh dokumen ini). API klien DB yang dikonsumsi: `js/db.js` hasil T-006.

## Keputusan Desain (menggantikan Task 2 pada plan Jalur A)

1. **Versi lokal = `meta.excel_sha256` di dalam DB** (dari hasil `dbClient.init()` atau `dbClient.getMeta()`). Tidak ada `localStorage`; parameter `storage` pada rancangan lama dihapus. Alasan: `localStorage` bisa tidak sinkron dengan isi OPFS (mis. OPFS dibersihkan browser).
2. **Dua pintu terpisah:** `openDatabase(dbClient)` hanya membuka DB lokal (OPFS, Cache API, atau unduh bila belum ada) dan TIDAK menyentuh `hierarchy.json`; `syncDatabase(dbClient, { force })` = `openDatabase` + cek versi jarak jauh + pembaruan. Alasan: di jaringan "lie-fi" lapangan, pencarian tidak boleh menunggu cek versi. (T-009 memanggil `openDatabase` lebih dulu, lalu `syncDatabase` di latar belakang.)
3. **Satu salinan (D-016 butir 2c):** biner `.sqlite` masuk Cache API HANYA bila backend `memory`; bila backend `opfs-sahpool`, sisa salinan di Cache API dihapus. Batasan yang diterima: tab kedua yang jatuh ke backend `memory` saat offline tidak punya salinan Cache API dan tidak bisa membuka DB.
4. **Hierarki konsisten dengan DB:** `syncDatabase` hanya menimpa `hierarchy.json` di cache bila `excel_sha256`-nya sama dengan DB aktif sesudah pembaruan. Bila sama sekali belum ada di cache, `loadHierarchy` boleh menyimpan hasil unduhan pertama.
5. **Pembaruan aman:** unduh penuh ke memori, validasi panjang (Content-Length), `dbClient.reload()` (T-006 memvalidasi integritas dan tidak menyentuh DB aktif bila gagal), baru kemudian memperbarui cache. Kegagalan sesudah cek versi berhasil = `state: "error"`, DB lama tetap dipakai. Kegagalan cek versi (offline, timeout, HTML 200, JSON tidak valid) = `state: "offline-fallback"`.
6. **Tanpa cache HTTP:** permintaan `hierarchy.json` jarak jauh dan unduhan `.sqlite` memakai `{ cache: "no-store" }`. Cek versi punya batas waktu `remoteTimeoutMs` (default 8000 ms) lewat `AbortSignal.timeout`.
7. **Progress lewat `subscribe(listener)` + `getStatus().progress`**, bukan callback `onProgress`. UI (T-009/T-010) menampilkan banner dari status.
8. **Untuk T-010:** `sw.js` TIDAK boleh men-cache `./data/master-komoditas.sqlite` (akan menggandakan salinan) dan harus meneruskan permintaan data tanpa mengubahnya (mode `no-store` harus dihormati).

## Global Constraints

- Zero Build: tanpa bundler, tanpa `npm install`; JS ES module native; test dengan `node --test` (tanpa argumen; `node --test tests/` gagal di Node 22).
- Path lokal relatif (`./data/hierarchy.json`, `./data/master-komoditas.sqlite`); tanpa path absolut `/` sebagai default.
- Satu salinan DB (D-016 butir 2c): "Cache API hanya menyimpan biner `.sqlite` saat `opfs-sahpool` tidak tersedia".
- Sync Manager membandingkan `excel_sha256` (D-010); `hierarchy.json` berbentuk `{ schema_version, excel_sha256, build_utc, items }`.
- Data di `data/` dan `doc/` tidak diubah oleh kode frontend. `js/db.js`, `js/db-worker.js`, `js/db-queries.js` tidak diubah di task ini.
- Hanya `js/`, `tests/test_sync.test.js`, `tests/browser/sync_check.html`, `tests/browser/sync_scenario.mjs` yang disentuh dan di-stage.

## Review Focus

- **Jaringan lemah (lie-fi) menahan pencarian:** cek versi yang menggantung tidak boleh menunda DB siap, dan harus berakhir `offline-fallback` setelah batas waktu. Dipatok oleh `openDatabase is independent of the hierarchy request` dan `syncDatabase treats a hung version check as offline`.
- **Respons 200 yang bukan data (portal captive, HTML):** tidak boleh disimpan ke cache, tidak boleh dianggap versi baru, DB lama tetap. Dipatok oleh `loadHierarchy rejects a 200 HTML page` dan skenario browser C6.
- **Unduhan 5 MB terputus atau rusak:** tidak boleh menggantikan DB yang berfungsi, hierarki lama tetap. Dipatok oleh `syncDatabase rejects a truncated download before reload` dan `syncDatabase keeps the old DB and hierarchy when reload rejects`.
- **Dua pemicu bersamaan (bootstrap + tombol "Cek Pembaruan"):** satu unduhan saja. Dipatok oleh `syncDatabase is single-flight`.
- **Hierarki dan DB beda versi (CDN lambat memperbarui salah satunya) serta kuota Cache API penuh:** harus terlapor `version-mismatch` dan tidak menggagalkan pembukaan DB. Dipatok oleh `syncDatabase reports version-mismatch...` dan `openDatabase on memory backend survives a Cache API quota error`.

---

### Task 1 (`T-007`): `js/sync.js` + bukti browser

**Files:**
- Create: `js/sync.js`
- Create: `tests/test_sync.test.js`
- Create: `tests/browser/sync_check.html`
- Create: `tests/browser/sync_scenario.mjs`

**Interfaces:**
- Consumes (dari `js/db.js`, T-006): `dbClient.init(bufferProvider: () => Promise<ArrayBuffer>) -> Promise<{ backend: "opfs-sahpool" | "memory", meta: Record<string,string> | null }>` (provider hanya dipanggil bila DB belum ada di OPFS); `dbClient.isReady(): boolean`; `dbClient.getMeta(): Promise<Record<string,string>>`; `dbClient.reload(buffer: ArrayBuffer) -> Promise<{ backend, meta, opfsError }>` (menolak bila buffer korup; DB aktif tetap).
- Produces (dipakai T-009 dan T-010):
  - `createSyncManager({ hierarchyUrl = "./data/hierarchy.json", dbUrl = "./data/master-komoditas.sqlite", cacheName = "spkrt-data-v1", fetchImpl = globalThis.fetch.bind(globalThis), cacheStorage = globalThis.caches ?? null, remoteTimeoutMs = 8000 } = {})` mengembalikan objek dengan:
    - `loadHierarchy(): Promise<{ data: HierarchyDoc, source: "cache" | "network" }>`
    - `openDatabase(dbClient): Promise<{ backend: string | null, dbSha256: string | null, downloaded: boolean }>`
    - `syncDatabase(dbClient, { force = false } = {}): Promise<SyncResult>`
    - `getStatus(): SyncStatus` (salinan) dan `subscribe(listener: (status: SyncStatus) => void): () => void` (mengembalikan fungsi berhenti langganan)
  - `SyncResult = { state: "ready" | "offline-fallback" | "version-mismatch" | "error", updated: boolean, backend: string | null, dbSha256: string | null, remoteSha256: string | null, error: string | null }`
  - `SyncStatus = { state: "idle" | "opening" | "checking" | "downloading" | "ready" | "offline-fallback" | "version-mismatch" | "error", backend: string | null, dbSha256: string | null, remoteSha256: string | null, hierarchySha256: string | null, buildUtc: string | null, progress: { loaded: number, total: number | null } | null, error: string | null }`

- [ ] **Step 1: Tulis test yang gagal di `tests/test_sync.test.js`**

Pembantu test (tulis di kepala file; perilakunya dipakai semua test di bawah):

```javascript
import assert from "node:assert/strict";
import test from "node:test";
import { createSyncManager } from "../js/sync.js";

const HIER_URL = "./data/hierarchy.json";
const DB_URL = "./data/master-komoditas.sqlite";
const enc = (s) => new TextEncoder().encode(s);
const doc = (sha) => ({ schema_version: "1", excel_sha256: sha, build_utc: "2026-12-03T06:51:27Z", items: [] });
const jsonRes = (obj) => new Response(JSON.stringify(obj), { status: 200, headers: { "content-type": "application/json" } });
// "Isi DB" palsu = teks sha-nya; teks "CORRUPT" membuat fakeDb menolak.
const dbRes = (sha, headers = {}) => new Response(enc(sha), { status: 200, headers });

function makeFakeCache() {
  const api = { files: new Map(), log: [], failPut: false };
  const cache = {
    async match(url) { const f = api.files.get(url); return f ? new Response(f, { status: 200 }) : undefined; },
    async put(url, res) { api.log.push(`put ${url}`); if (api.failPut) throw new Error("QuotaExceededError"); api.files.set(url, new Uint8Array(await res.arrayBuffer())); },
    async delete(url) { api.log.push(`delete ${url}`); return api.files.delete(url); },
  };
  api.cacheStorage = { async open() { return cache; } };
  api.seed = (url, text) => api.files.set(url, enc(text));
  api.text = (url) => (api.files.has(url) ? new TextDecoder().decode(api.files.get(url)) : null);
  return api;
}

function makeFakeDb({ sha = null, backend = "opfs-sahpool" } = {}) { // sha=null: belum ada DB lokal
  const db = { sha, backend, ready: false, calls: [] };
  const decode = (buf) => new TextDecoder().decode(buf);
  db.init = async (provider) => {
    db.calls.push("init");
    if (db.sha === null) {
      const text = decode(await provider());
      if (text === "CORRUPT") throw new Error("SQLITE_NOTADB");
      db.sha = text;
    }
    db.ready = true;
    return { backend: db.backend, meta: { excel_sha256: db.sha } };
  };
  db.isReady = () => db.ready;
  db.getMeta = async () => ({ excel_sha256: db.sha });
  db.reload = async (buf) => {
    db.calls.push("reload");
    const text = decode(buf);
    if (text === "CORRUPT") throw new Error("SQLITE_NOTADB");
    db.sha = text;
    return { backend: db.backend, meta: { excel_sha256: db.sha } };
  };
  return db;
}

// routes: { [url]: (init) => Response | Promise<Response> }; URL tanpa rute = jaringan mati.
function makeFetch(routes) {
  const counts = {};
  const fetchImpl = async (url, init = {}) => {
    counts[url] = (counts[url] ?? 0) + 1;
    const handler = routes[url];
    if (!handler) throw new TypeError("Failed to fetch");
    return handler(init);
  };
  fetchImpl.counts = counts;
  return fetchImpl;
}
const hang = (init) => new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal.reason)));
function make(routes = {}, options = {}) {
  const cache = makeFakeCache();
  const fetchImpl = makeFetch(routes);
  const sync = createSyncManager({ cacheStorage: cache.cacheStorage, fetchImpl, remoteTimeoutMs: 50, ...options });
  return { cache, fetchImpl, sync };
}
```

Test (21 test; nama persis, karena dirujuk Review Focus):

```javascript
test("loadHierarchy serves the cache without touching the network", async () => {
  const { cache, fetchImpl, sync } = make();
  cache.seed(HIER_URL, JSON.stringify(doc("sha-a")));
  const out = await sync.loadHierarchy();
  assert.equal(out.source, "cache");
  assert.equal(out.data.excel_sha256, "sha-a");
  assert.equal(fetchImpl.counts[HIER_URL], undefined);
  assert.equal(sync.getStatus().hierarchySha256, "sha-a");
});

test("loadHierarchy fetches and caches on a miss", async () => {
  const { cache, sync } = make({ [HIER_URL]: () => jsonRes(doc("sha-n")) });
  const out = await sync.loadHierarchy();
  assert.equal(out.source, "network");
  assert.equal(JSON.parse(cache.text(HIER_URL)).excel_sha256, "sha-n");
});

test("loadHierarchy rejects a 200 HTML page (captive portal) and caches nothing", async () => {
  const html = () => new Response("<html>login</html>", { status: 200, headers: { "content-type": "text/html" } });
  const { cache, sync } = make({ [HIER_URL]: html });
  await assert.rejects(sync.loadHierarchy(), /hierarchy\.json/);
  assert.equal(cache.text(HIER_URL), null);
});

test("openDatabase downloads once on first run and keeps no Cache API copy for opfs-sahpool", async () => {
  const { cache, fetchImpl, sync } = make({ [DB_URL]: () => dbRes("sha-a") });
  const out = await sync.openDatabase(makeFakeDb({ sha: null, backend: "opfs-sahpool" }));
  assert.deepEqual(out, { backend: "opfs-sahpool", dbSha256: "sha-a", downloaded: true });
  assert.equal(fetchImpl.counts[DB_URL], 1);
  assert.equal(cache.text(DB_URL), null);
  assert.equal(sync.getStatus().state, "ready");
});

test("openDatabase never downloads when a local DB already exists", async () => {
  const { fetchImpl, sync } = make({ [DB_URL]: () => dbRes("sha-x") });
  const out = await sync.openDatabase(makeFakeDb({ sha: "sha-a" }));
  assert.deepEqual(out, { backend: "opfs-sahpool", dbSha256: "sha-a", downloaded: false });
  assert.equal(fetchImpl.counts[DB_URL], undefined);
});

test("openDatabase on memory backend stores the buffer in Cache API and the next session reuses it", async () => {
  const { cache, fetchImpl, sync } = make({ [DB_URL]: () => dbRes("sha-a") });
  await sync.openDatabase(makeFakeDb({ sha: null, backend: "memory" }));
  assert.equal(cache.text(DB_URL), "sha-a");
  const next = createSyncManager({ cacheStorage: cache.cacheStorage, fetchImpl });
  const out = await next.openDatabase(makeFakeDb({ sha: null, backend: "memory" }));
  assert.equal(out.downloaded, false);
  assert.equal(fetchImpl.counts[DB_URL], 1);
});

test("openDatabase on memory backend survives a Cache API quota error", async () => {
  const { cache, sync } = make({ [DB_URL]: () => dbRes("sha-a") });
  cache.failPut = true;
  const out = await sync.openDatabase(makeFakeDb({ sha: null, backend: "memory" }));
  assert.equal(out.dbSha256, "sha-a");
  assert.equal(sync.getStatus().state, "ready");
});

test("openDatabase on opfs-sahpool deletes a leftover Cache API copy", async () => {
  const { cache, sync } = make();
  cache.seed(DB_URL, "sha-old");
  await sync.openDatabase(makeFakeDb({ sha: "sha-a", backend: "opfs-sahpool" }));
  assert.equal(cache.text(DB_URL), null);
});

test("openDatabase is independent of the hierarchy request", async () => {
  const { fetchImpl, sync } = make({ [HIER_URL]: () => new Promise(() => {}) });
  const out = await sync.openDatabase(makeFakeDb({ sha: "sha-a" }));
  assert.equal(out.dbSha256, "sha-a");
  assert.equal(fetchImpl.counts[HIER_URL], undefined);
});

test("openDatabase rejects offline on first run and can be retried", async () => {
  const routes = {};
  const { sync } = make(routes);
  const db = makeFakeDb({ sha: null });
  await assert.rejects(sync.openDatabase(db), /Failed to fetch/);
  assert.equal(sync.getStatus().state, "error");
  routes[DB_URL] = () => dbRes("sha-a");
  const out = await sync.openDatabase(db);
  assert.equal(out.dbSha256, "sha-a");
});

test("syncDatabase skips the download when excel_sha256 matches and refreshes the hierarchy cache", async () => {
  const { cache, fetchImpl, sync } = make({ [HIER_URL]: () => jsonRes(doc("sha-a")) });
  const out = await sync.syncDatabase(makeFakeDb({ sha: "sha-a" }));
  assert.deepEqual([out.state, out.updated, out.error], ["ready", false, null]);
  assert.equal(fetchImpl.counts[DB_URL], undefined);
  assert.equal(JSON.parse(cache.text(HIER_URL)).excel_sha256, "sha-a");
});

test("syncDatabase downloads, reloads, then updates the hierarchy cache when excel_sha256 differs", async () => {
  const { cache, sync } = make({ [HIER_URL]: () => jsonRes(doc("sha-b")), [DB_URL]: () => dbRes("sha-b", { "content-length": "5" }) });
  cache.seed(HIER_URL, JSON.stringify(doc("sha-a")));
  const db = makeFakeDb({ sha: "sha-a" });
  const states = [];
  const progress = [];
  sync.subscribe((s) => { states.push(s.state); if (s.progress) progress.push(s.progress); });
  const out = await sync.syncDatabase(db);
  assert.deepEqual(out, { state: "ready", updated: true, backend: "opfs-sahpool", dbSha256: "sha-b", remoteSha256: "sha-b", error: null });
  assert.equal(db.sha, "sha-b");
  assert.equal(JSON.parse(cache.text(HIER_URL)).excel_sha256, "sha-b");
  assert.ok(["checking", "downloading", "ready"].every((s) => states.includes(s)));
  assert.deepEqual(progress.at(-1), { loaded: 5, total: 5 });
});

test("syncDatabase falls back to the local DB when offline", async () => {
  const { sync } = make();
  const db = makeFakeDb({ sha: "sha-a" });
  const out = await sync.syncDatabase(db);
  assert.deepEqual([out.state, out.updated, out.dbSha256, out.remoteSha256], ["offline-fallback", false, "sha-a", null]);
  assert.match(out.error, /Failed to fetch/);
  assert.ok(!db.calls.includes("reload"));
});

test("syncDatabase treats a hung version check as offline", async () => {
  const { sync } = make({ [HIER_URL]: hang }, { remoteTimeoutMs: 20 });
  const out = await sync.syncDatabase(makeFakeDb({ sha: "sha-a" }));
  assert.equal(out.state, "offline-fallback");
  assert.equal(out.updated, false);
});

test("syncDatabase keeps the old DB and hierarchy when reload rejects", async () => {
  const { cache, sync } = make({ [HIER_URL]: () => jsonRes(doc("sha-b")), [DB_URL]: () => dbRes("CORRUPT") });
  cache.seed(HIER_URL, JSON.stringify(doc("sha-a")));
  const db = makeFakeDb({ sha: "sha-a" });
  const out = await sync.syncDatabase(db);
  assert.deepEqual([out.state, out.updated, out.dbSha256], ["error", false, "sha-a"]);
  assert.match(out.error, /SQLITE_NOTADB/);
  assert.equal(db.sha, "sha-a");
  assert.equal(JSON.parse(cache.text(HIER_URL)).excel_sha256, "sha-a");
});

test("syncDatabase reports version-mismatch when the downloaded DB is not the advertised version", async () => {
  const { cache, sync } = make({ [HIER_URL]: () => jsonRes(doc("sha-b")), [DB_URL]: () => dbRes("sha-stale") });
  cache.seed(HIER_URL, JSON.stringify(doc("sha-a")));
  const out = await sync.syncDatabase(makeFakeDb({ sha: "sha-a" }));
  assert.deepEqual([out.state, out.updated, out.dbSha256, out.remoteSha256], ["version-mismatch", true, "sha-stale", "sha-b"]);
  assert.equal(JSON.parse(cache.text(HIER_URL)).excel_sha256, "sha-a");
});

test("syncDatabase is single-flight", async () => {
  const { fetchImpl, sync } = make({ [HIER_URL]: () => jsonRes(doc("sha-b")), [DB_URL]: () => dbRes("sha-b") });
  const db = makeFakeDb({ sha: "sha-a" });
  const [x, y] = await Promise.all([sync.syncDatabase(db), sync.syncDatabase(db)]);
  assert.strictEqual(x, y);
  assert.equal(fetchImpl.counts[DB_URL], 1);
  assert.equal(db.calls.filter((c) => c === "reload").length, 1);
});

test("syncDatabase force re-downloads even when excel_sha256 matches", async () => {
  const { fetchImpl, sync } = make({ [HIER_URL]: () => jsonRes(doc("sha-a")), [DB_URL]: () => dbRes("sha-a") });
  const out = await sync.syncDatabase(makeFakeDb({ sha: "sha-a" }), { force: true });
  assert.equal(out.updated, true);
  assert.equal(fetchImpl.counts[DB_URL], 1);
});

test("syncDatabase rejects a truncated download before reload", async () => {
  const { sync } = make({ [HIER_URL]: () => jsonRes(doc("sha-b")), [DB_URL]: () => dbRes("sha-b", { "content-length": "99" }) });
  const db = makeFakeDb({ sha: "sha-a" });
  const out = await sync.syncDatabase(db);
  assert.deepEqual([out.state, out.updated], ["error", false]);
  assert.match(out.error, /terpotong/);
  assert.ok(!db.calls.includes("reload"));
});

test("download progress ignores Content-Length when the body is content-encoded", async () => {
  const gz = () => dbRes("sha-b", { "content-encoding": "gzip", "content-length": "2" });
  const { sync } = make({ [HIER_URL]: () => jsonRes(doc("sha-b")), [DB_URL]: gz });
  const progress = [];
  sync.subscribe((s) => { if (s.progress) progress.push(s.progress); });
  const out = await sync.syncDatabase(makeFakeDb({ sha: "sha-a" }));
  assert.equal(out.updated, true);
  assert.ok(progress.length > 0 && progress.every((p) => p.total === null));
});

test("works without Cache API (cacheStorage null)", async () => {
  const fetchImpl = makeFetch({ [HIER_URL]: () => jsonRes(doc("sha-n")), [DB_URL]: () => dbRes("sha-a") });
  const sync = createSyncManager({ cacheStorage: null, fetchImpl });
  assert.equal((await sync.loadHierarchy()).source, "network");
  const out = await sync.openDatabase(makeFakeDb({ sha: null, backend: "memory" }));
  assert.equal(out.dbSha256, "sha-a");
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `node --test tests/test_sync.test.js`
Expected: FAIL (`ERR_MODULE_NOT_FOUND ... js/sync.js`).

- [ ] **Step 3: Implementasi `js/sync.js` (signature di blok Interfaces)**

Nilai dan perilaku yang tidak boleh dipilih sendiri:
- Kunci Cache API = string `hierarchyUrl` dan `dbUrl` apa adanya; nama cache = `cacheName`. Semua operasi Cache API (`open`, `match`, `put`, `delete`) dibungkus agar kegagalannya (termasuk kuota) tidak pernah menggagalkan `openDatabase`/`loadHierarchy`/`syncDatabase`; `cacheStorage === null` = tanpa cache. Biner DB disimpan sebagai `new Response(buffer, { headers: { "content-type": "application/octet-stream" } })`.
- `loadHierarchy`: cache hit -> kembalikan tanpa jaringan; miss -> `fetchImpl(hierarchyUrl)`, validasi, simpan, `source: "network"`. Validasi (dipakai juga cek versi): `res.ok`, body JSON, `Array.isArray(data.items)`, `typeof data.excel_sha256 === "string"` dan tidak kosong; gagal -> `Error` yang pesannya diawali `hierarchy.json`. Mengisi `hierarchySha256` dan `buildUtc` di status.
- `openDatabase` single-flight (promise dibersihkan saat gagal agar bisa diulang). Bila `dbClient.isReady()` sudah true, lewati `init` dan ambil `dbSha256` dari `dbClient.getMeta()`. `bufferProvider` yang diberikan ke `dbClient.init`: Cache API dulu (hit = `downloaded: false`), jika tidak ada unduh dari jaringan (state `downloading`, `downloaded: true`). Sesudah `init` sukses: backend `memory` dan buffer baru diunduh -> `cache.put(dbUrl, ...)`; backend `opfs-sahpool` -> `cache.delete(dbUrl)`. Biner TIDAK boleh masuk cache sebelum `init` sukses.
- Unduhan DB: `fetchImpl(dbUrl, { cache: "no-store" })`; `!res.ok` -> `Error("HTTP <status>")`; baca `res.body.getReader()` per potongan (bila `res.body` null, pakai `arrayBuffer()`); `total` = `Content-Length` bila ada DAN tidak ada header `Content-Encoding`, selain itu `null`; tiap potongan memancarkan `progress: { loaded, total }`; bila `total !== null && loaded !== total` -> `Error("unduhan terpotong: <loaded> dari <total> byte")`; `loaded === 0` juga error.
- `syncDatabase` single-flight (panggilan bersamaan mengembalikan promise yang sama; `force` panggilan kedua diabaikan). Urutan: `openDatabase` (menolak bila DB tidak bisa dibuka) -> state `checking` -> ambil hierarki jarak jauh (`{ cache: "no-store", signal: AbortSignal.timeout(remoteTimeoutMs) }`, tervalidasi seperti di atas; gagal apa pun -> `offline-fallback`, `remoteSha256: null`, `error` berisi pesan error) -> bila `!force` dan `remote.excel_sha256 === dbSha256`: simpan hierarki jarak jauh ke cache, state `ready`, `updated: false` -> selain itu unduh DB, `dbClient.reload(buffer)` (gagal -> `error`, tidak ada perubahan cache), perbarui `backend`/`dbSha256` dari hasil `reload`, terapkan aturan cache backend (`memory` -> put DB, `opfs-sahpool` -> delete DB), lalu bila `dbSha256 === remote.excel_sha256` simpan hierarki jarak jauh dan state `ready`, bila tidak state `version-mismatch` (hierarki di cache tidak disentuh); `updated: true` keduanya. Kegagalan sesudah cek versi berhasil = `state: "error"`, `updated: false`, `error` = pesan.
- `subscribe`/`getStatus`: setiap perubahan status (state, progress, sha, error) memanggil semua listener dengan salinan; `getStatus()` mengembalikan salinan.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `node --test tests/test_sync.test.js`
Expected: `# tests 21`, `# pass 21`, `# fail 0`.

- [ ] **Step 5: Harness browser `tests/browser/sync_check.html`**

Halaman minimal: `<script type="module">` yang mengimpor `createDbClient` dari `../../js/db.js` dan `createSyncManager` dari `../../js/sync.js`, mengisi `window.__sync = { createDbClient, createSyncManager }`, lalu `window.__ready = true`. Seluruh logika skenario berada di `page.evaluate` pada file skenario (Step 6).

- [ ] **Step 6: Skenario `tests/browser/sync_scenario.mjs` (mode `webcheck run`)**

Ekspor `name = "sync_scenario"` dan `run({ page, baseUrl, root, timeout }) -> { pass, fail, logText }` (nama file TIDAK boleh berpola `*.test.*`). Siapkan data lewat `ensureSpikeData({ root })` dari `../../tools/webcheck-data.mjs` dan baca `root/.spike-data/manifest.json` (`A`, `B`, `Bp`: `size`, `excel_sha256`, `url`). Halaman berada di `/tests/browser/`, jadi semua URL diberikan eksplisit: `hierarchyUrl: "/data/hierarchy.json"`, `dbUrl: "/data/master-komoditas.sqlite"`. `fetchImpl` di halaman membaca tabel rute yang bisa diganti per cek, menghitung panggilan per URL, dan meneruskan ke `fetch` asli bila rute tidak ditimpa. Muat ulang halaman (`page.goto`) di antara sesi dan beri jeda 500 ms agar worker lama melepas OPFS. Tiap baris tabel = satu `PASS`/`FAIL` di `logText` (total 32 cek):

| ID | Sesi halaman | Penyiapan | Aksi | Harus benar |
| --- | --- | --- | --- | --- |
| C1 | P1 | hapus folder OPFS `spkrt-sahpool` dan cache `spkrt-data-v1`; fetch asli | `openDatabase(client)` | `backend === "opfs-sahpool"`; `downloaded === true`; `dbSha256 === A.excel_sha256`; hitungan `dbUrl` = 1; `caches.open("spkrt-data-v1")` tidak memiliki `dbUrl`; `client.search("beras").length > 0` |
| C2 | P2 (halaman dimuat ulang) | client dan manager baru; fetch asli | `openDatabase` | `downloaded === false`; hitungan `dbUrl` = 0; `dbSha256 === A.excel_sha256` |
| C3 | P2 | rute hierarki = asli (sha A) | `syncDatabase` | `updated === false`; `state === "ready"`; hitungan `dbUrl` = 0 |
| C4 | P2 | rute hierarki = dokumen palsu dengan `excel_sha256 = B.excel_sha256`; rute `dbUrl` = `fetch("/.spike-data/B.sqlite")` | `syncDatabase` | `updated === true`; `state === "ready"`; `dbSha256 === B.excel_sha256`; `search("qwertyzbeta").length > 0`; hierarki di Cache API ber-`excel_sha256 === B`; hitungan `dbUrl` = 1 |
| C5 | P2 | rute hierarki melempar `TypeError` | `syncDatabase` | `state === "offline-fallback"`; `updated === false`; `search("qwertyzbeta").length > 0` |
| C6 | P2 | rute hierarki = dokumen sha `Bp`; rute `dbUrl` = 100 byte acak | `syncDatabase` | `state === "error"`; `updated === false`; `dbSha256 === B.excel_sha256`; `search("qwertyzbeta").length > 0`; hierarki di Cache API masih sha B |
| C7 | P3 (dimuat ulang, OPFS dan cache direset) | klien pemegang pool H memanggil `openDatabase`; manager baru ber-`cacheName: "spkrt-data-v1-mem"` dan klien M | `openDatabase(M)` | `backend === "memory"`; `downloaded === true`; byte entri `dbUrl` di cache `spkrt-data-v1-mem` = `A.size` |
| C8 | P3 | H masih terbuka; manager baru (`cacheName` sama) dan klien M2; hitungan baru | `openDatabase(M2)` | `backend === "memory"`; `downloaded === false`; hitungan `dbUrl` = 0 |

- [ ] **Step 7: Jalankan skenario browser**

Run: `node tools/webcheck.mjs run tests/browser/sync_scenario.mjs`
Expected: kode keluar `0`, baris `PASS sync_scenario checks=32 pass=32 fail=0`. Kode keluar `1` -> baca `tmp/webcheck/sync_scenario.log`; kode keluar `2` (`ENV ERROR`) -> berhenti dan laporkan, jangan memasang apa pun.

- [ ] **Step 8: Verifikasi akhir dan handoff**

1. `node --test` (tanpa argumen). Expected: `# tests 76`, `# pass 76`, `# fail 0` (55 sebelumnya + 21).
2. `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py`. Expected: `Ran 30 tests` / `OK`.
3. `git add -- js/sync.js tests/test_sync.test.js tests/browser/sync_check.html tests/browser/sync_scenario.mjs` (stage saja; Reviewer yang commit), lalu `git_status` untuk memastikan `js/db*.js` tidak berubah.
4. Kirim handoff ke Reviewer sesuai `.rules/protocol-inbox.md`; bagian "Uji web" memuat keluaran `webcheck:` sampai `RESULT:` dan kode keluar `0`.

---

## Self-Review

1. **Spec coverage:** cek `excel_sha256` (test 11 dan 12 untuk `syncDatabase`, skenario C3/C4); progress unduh (test 12 dan 20, serta `subscribe`/`getStatus().progress`); aturan satu salinan (test 4, 6, 8, skenario C1, C7, C8); fallback offline (test 10, 13, 14, skenario C5). Kebutuhan D-016 "update `excel_sha256` menimpa atomik" ditangani `dbClient.reload` (T-006) dan test 15.
2. **Step scan:** tiap langkah punya satu hasil yang bisa dicek; badan `js/sync.js` tidak ditulis, hanya signature, nilai, dan urutan yang tidak ditentukan test.
3. **Konsistensi tipe:** `openDatabase`, `syncDatabase`, `SyncResult`, `SyncStatus`, `createSyncManager` identik di Interfaces, test, dan Step 3; nama state konsisten (`offline-fallback`, `version-mismatch`).
4. **Review Focus:** kelima baris punya test bernama di Task 1.
5. **Proporsi:** satu task, satu file sumber baru; panjang plan didominasi kode test yang menentukan perilaku.
