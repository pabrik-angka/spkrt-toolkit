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
