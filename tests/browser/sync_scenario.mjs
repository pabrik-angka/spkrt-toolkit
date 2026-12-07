// Skenario browser T-007 (mode `webcheck run`): bukti nyata js/sync.js dengan Cache API,
// OPFS (opfs-sahpool), fallback memory, dan worker js/db-worker.js.
// Menjalankan: node tools/webcheck.mjs run tests/browser/sync_scenario.mjs
// Cek C1-C8 (total 32) mengikuti tabel Step 6 pada
// docs/superpowers/plans/2026-12-07-sync-manager.md.
import fs from "node:fs";
import path from "node:path";
import { ensureSpikeData } from "../../tools/webcheck-data.mjs";

export const name = "sync_scenario";

const HARNESS = "tests/browser/sync_check.html";
const HIER = "/data/hierarchy.json";
const DB = "/data/master-komoditas.sqlite";
const CACHE = "spkrt-data-v1";
const CACHE_MEM = "spkrt-data-v1-mem";
const RELEASE_MS = 500;

// Dipasang di halaman: fetch berute + penghitung, pembuat klien/manager, dan pembantu storage.
function installHelpers({ HIER, DB }) {
  const t = { routes: {}, counts: {}, clients: [], vars: {} };
  t.fetchImpl = async (url, init = {}) => {
    const key = String(url);
    t.counts[key] = (t.counts[key] ?? 0) + 1;
    const route = t.routes[key];
    if (route) return route(init);
    return fetch(url, init);
  };
  t.setRoute = (url, spec) => {
    if (!spec) {
      delete t.routes[url];
    } else if (spec.kind === "json") {
      t.routes[url] = () =>
        new Response(JSON.stringify(spec.body), { status: 200, headers: { "content-type": "application/json" } });
    } else if (spec.kind === "throw") {
      t.routes[url] = () => {
        throw new TypeError("Failed to fetch (simulasi offline)");
      };
    } else if (spec.kind === "forward") {
      t.routes[url] = (init) => fetch(spec.to, init);
    } else if (spec.kind === "random") {
      t.routes[url] = () => new Response(crypto.getRandomValues(new Uint8Array(spec.size)), { status: 200 });
    }
  };
  t.resetCounts = () => {
    t.counts = {};
  };
  t.manager = (opts = {}) =>
    window.__sync.createSyncManager({ hierarchyUrl: HIER, dbUrl: DB, fetchImpl: t.fetchImpl, ...opts });
  t.client = () => {
    const c = window.__sync.createDbClient();
    t.clients.push(c);
    return c;
  };
  t.resetStorage = async (cacheNames) => {
    const root = await navigator.storage.getDirectory();
    try {
      await root.removeEntry("spkrt-sahpool", { recursive: true });
    } catch (error) {
      if (error?.name !== "NotFoundError") throw error;
    }
    for (const n of cacheNames) await caches.delete(n);
  };
  t.cached = async (cacheName, url) => {
    const cache = await caches.open(cacheName);
    const res = await cache.match(url);
    return res ? new Uint8Array(await res.arrayBuffer()) : null;
  };
  t.cachedJson = async (cacheName, url) => {
    const bytes = await t.cached(cacheName, url);
    return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null;
  };
  t.closeAll = () => {
    for (const c of t.clients) c.close();
    t.clients = [];
  };
  window.__t = t;
}

const fakeDoc = (sha) => ({ schema_version: "1", excel_sha256: sha, build_utc: "2026-12-07T00:00:00Z", items: [] });

export async function run({ page, baseUrl, root, timeout }) {
  await ensureSpikeData({ root });
  const m = JSON.parse(fs.readFileSync(path.join(root, ".spike-data", "manifest.json"), "utf8"));
  const log = [];
  let pass = 0;
  let fail = 0;

  log.push(`manifest: A=${m.A.size}B ${m.A.excel_sha256} | B=${m.B.size}B ${m.B.excel_sha256} | Bp=${m.Bp.size}B ${m.Bp.excel_sha256}`);

  // Satu grup = satu baris tabel; bila aksi melempar, semua cek grup itu dicatat FAIL
  // agar total cek tetap 32.
  async function group(id, labels, fn) {
    let results;
    try {
      results = await fn();
    } catch (error) {
      const msg = String(error?.message ?? error).split("\n")[0];
      for (const label of labels) {
        fail++;
        log.push(`FAIL ${id} ${label} | aksi gagal: ${msg}`);
      }
      return;
    }
    labels.forEach((label, i) => {
      const [ok, detail] = results[i];
      if (ok) pass++;
      else fail++;
      log.push(`${ok ? "PASS" : "FAIL"} ${id} ${label}${detail !== undefined ? ` | ${detail}` : ""}`);
    });
  }

  // Penyaring sinyal browser. Skenario ini mengembalikan allowBrowserErrors: true dan
  // menegakkan sendiri daftar sinyal yang diizinkan; sinyal lain = FAIL.
  //  (a) requestfailed net::ERR_ABORTED pada unduhan .sqlite yang dibaca bertahap
  //      (res.body.getReader()): Chromium melaporkannya walau body diterima lengkap
  //      (Resource Timing mencatat encodedBodySize = ukuran berkas; ukuran/sha dicek C1/C4/C7).
  //  (b) console.error "spkrt-sahpool ... NoModificationAllowedError" hanya di sesi P3, tempat
  //      klien kedua sengaja gagal memasang OPFS-SAHPool agar jatuh ke backend memory.
  let phase = "init";
  const allowedAborted = new Set([`${baseUrl}${DB}`, `${baseUrl}${m.B.url}`]);
  const ignored = { aborted: 0, sahpool: 0 };
  const unexpected = [];
  page.on("requestfailed", (r) => {
    const err = r.failure()?.errorText ?? "";
    if (err === "net::ERR_ABORTED" && allowedAborted.has(r.url())) ignored.aborted++;
    else unexpected.push(`requestfailed: ${r.url()} ${err}`.trim());
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (phase === "P3" && /^spkrt-sahpool\b/.test(text) && text.includes("NoModificationAllowedError")) ignored.sahpool++;
    else if (/favicon\.ico/.test(msg.location()?.url ?? "")) return;
    else unexpected.push(`console.error: ${text}`);
  });
  page.on("pageerror", (e) => unexpected.push(`pageerror: ${e.message}`));
  page.on("response", (res) => {
    if (res.status() < 400) return;
    if (new URL(res.url()).pathname === "/favicon.ico") return;
    unexpected.push(`http: ${res.status()} ${res.url()}`);
  });

  async function openSession(label) {
    await page.evaluate(() => window.__t?.closeAll()).catch(() => {});
    await page.waitForTimeout(RELEASE_MS);
    await page.goto(`${baseUrl}/${HARNESS}?p=${label}`, { waitUntil: "load", timeout });
    await page.waitForFunction(() => window.__ready === true, null, { timeout });
    await page.evaluate(installHelpers, { HIER, DB });
    phase = label;
    log.push(`--- sesi ${label} ---`);
  }

  // ---------- P1 ----------
  await openSession("P1");
  await group("C1", [
    "backend opfs-sahpool",
    "downloaded true",
    "dbSha256 = A",
    "hitungan dbUrl = 1",
    "Cache API tidak memiliki dbUrl",
    'search("beras") > 0',
  ], async () => {
    const r = await page.evaluate(async ({ CACHE, DB }) => {
      const t = window.__t;
      await t.resetStorage([CACHE]);
      t.resetCounts();
      const client = t.client();
      const out = await t.manager().openDatabase(client);
      const cachedDb = await t.cached(CACHE, DB);
      const hits = (await client.search("beras")).length;
      return { out, count: t.counts[DB] ?? 0, cachedDb: cachedDb !== null, hits };
    }, { CACHE, DB });
    return [
      [r.out.backend === "opfs-sahpool", r.out.backend],
      [r.out.downloaded === true, String(r.out.downloaded)],
      [r.out.dbSha256 === m.A.excel_sha256, r.out.dbSha256],
      [r.count === 1, `count=${r.count}`],
      [r.cachedDb === false, `ada=${r.cachedDb}`],
      [r.hits > 0, `hits=${r.hits}`],
    ];
  });

  // ---------- P2 ----------
  await openSession("P2");
  await group("C2", ["downloaded false", "hitungan dbUrl = 0", "dbSha256 = A"], async () => {
    const r = await page.evaluate(async () => {
      const t = window.__t;
      t.resetCounts();
      t.vars.client = t.client();
      t.vars.mgr = t.manager();
      const out = await t.vars.mgr.openDatabase(t.vars.client);
      return { out, count: t.counts["/data/master-komoditas.sqlite"] ?? 0 };
    });
    return [
      [r.out.downloaded === false, String(r.out.downloaded)],
      [r.count === 0, `count=${r.count}`],
      [r.out.dbSha256 === m.A.excel_sha256, r.out.dbSha256],
    ];
  });

  async function syncWith(routes) {
    return page.evaluate(async ({ routes, CACHE, HIER, DB }) => {
      const t = window.__t;
      t.setRoute(HIER, routes.hier ?? null);
      t.setRoute(DB, routes.db ?? null);
      t.resetCounts();
      const out = await t.vars.mgr.syncDatabase(t.vars.client);
      const hits = routes.term ? (await t.vars.client.search(routes.term)).length : null;
      const hier = await t.cachedJson(CACHE, HIER);
      return { out, count: t.counts[DB] ?? 0, hits, cachedHierSha: hier?.excel_sha256 ?? null };
    }, { routes, CACHE, HIER, DB });
  }

  await group("C3", ["updated false", 'state "ready"', "hitungan dbUrl = 0"], async () => {
    const r = await syncWith({});
    return [
      [r.out.updated === false, `${r.out.updated} remote=${r.out.remoteSha256} error=${r.out.error}`],
      [r.out.state === "ready", r.out.state],
      [r.count === 0, `count=${r.count}`],
    ];
  });

  await group("C4", [
    "updated true",
    'state "ready"',
    "dbSha256 = B",
    'search("qwertyzbeta") > 0',
    "hierarki di Cache API = B",
    "hitungan dbUrl = 1",
  ], async () => {
    const r = await syncWith({
      hier: { kind: "json", body: fakeDoc(m.B.excel_sha256) },
      db: { kind: "forward", to: m.B.url },
      term: "qwertyzbeta",
    });
    return [
      [r.out.updated === true, `${r.out.updated} error=${r.out.error}`],
      [r.out.state === "ready", r.out.state],
      [r.out.dbSha256 === m.B.excel_sha256, r.out.dbSha256],
      [r.hits > 0, `hits=${r.hits}`],
      [r.cachedHierSha === m.B.excel_sha256, r.cachedHierSha],
      [r.count === 1, `count=${r.count}`],
    ];
  });

  await group("C5", ['state "offline-fallback"', "updated false", 'search("qwertyzbeta") > 0'], async () => {
    const r = await syncWith({ hier: { kind: "throw" }, term: "qwertyzbeta" });
    return [
      [r.out.state === "offline-fallback", `${r.out.state} error=${r.out.error}`],
      [r.out.updated === false, String(r.out.updated)],
      [r.hits > 0, `hits=${r.hits}`],
    ];
  });

  await group("C6", [
    'state "error"',
    "updated false",
    "dbSha256 tetap B",
    'search("qwertyzbeta") > 0',
    "hierarki di Cache API tetap B",
  ], async () => {
    const r = await syncWith({
      hier: { kind: "json", body: fakeDoc(m.Bp.excel_sha256) },
      db: { kind: "random", size: 100 },
      term: "qwertyzbeta",
    });
    return [
      [r.out.state === "error", `${r.out.state} error=${r.out.error}`],
      [r.out.updated === false, String(r.out.updated)],
      [r.out.dbSha256 === m.B.excel_sha256, r.out.dbSha256],
      [r.hits > 0, `hits=${r.hits}`],
      [r.cachedHierSha === m.B.excel_sha256, r.cachedHierSha],
    ];
  });

  // ---------- P3 ----------
  await openSession("P3");
  await group("C7", ['backend "memory"', "downloaded true", "byte dbUrl di cache -mem = A.size"], async () => {
    const r = await page.evaluate(async ({ CACHE, CACHE_MEM, DB }) => {
      const t = window.__t;
      await t.resetStorage([CACHE, CACHE_MEM]);
      t.vars.holder = t.client();
      const held = await t.manager().openDatabase(t.vars.holder);
      const out = await t.manager({ cacheName: CACHE_MEM }).openDatabase(t.client());
      const bytes = await t.cached(CACHE_MEM, DB);
      return { held, out, size: bytes ? bytes.byteLength : null };
    }, { CACHE, CACHE_MEM, DB });
    log.push(`  C7 pemegang pool H: backend=${r.held.backend}`);
    return [
      [r.out.backend === "memory", r.out.backend],
      [r.out.downloaded === true, String(r.out.downloaded)],
      [r.size === m.A.size, `size=${r.size} A.size=${m.A.size}`],
    ];
  });

  await group("C8", ['backend "memory"', "downloaded false", "hitungan dbUrl = 0"], async () => {
    const r = await page.evaluate(async ({ CACHE_MEM, DB }) => {
      const t = window.__t;
      t.resetCounts();
      const out = await t.manager({ cacheName: CACHE_MEM }).openDatabase(t.client());
      return { out, count: t.counts[DB] ?? 0 };
    }, { CACHE_MEM, DB });
    return [
      [r.out.backend === "memory", r.out.backend],
      [r.out.downloaded === false, String(r.out.downloaded)],
      [r.count === 0, `count=${r.count}`],
    ];
  });

  await page.evaluate(() => window.__t?.closeAll()).catch(() => {});
  await page.waitForTimeout(RELEASE_MS);
  log.push(`sinyal diizinkan: requestfailed ERR_ABORTED .sqlite=${ignored.aborted}, console.error spkrt-sahpool P3=${ignored.sahpool}`);
  for (const s of unexpected) {
    fail++;
    log.push(`FAIL sinyal browser tak terduga | ${s}`);
  }
  log.push(`RESULT sync_scenario checks=${pass + fail} pass=${pass} fail=${fail}`);
  return { pass, fail, logText: log.join("\n") + "\n", allowBrowserErrors: true };
}
