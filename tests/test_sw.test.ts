// T-057 (D-059, D-028, D-045): unit test service worker src/pwa/sw.ts di node:vm dengan stripTypeScriptTypes + Cache API palsu.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SCOPE = "https://example.test/app/";
const SQLITE_DIR = "https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/";
const WASM_PATH = "assets/sqlite3-abc123.wasm";
const DEFAULT_MANIFEST = [
  { url: "index.html", revision: "rev-index-1" },
  { url: "manifest.json", revision: "rev-manifest-1" },
  { url: "assets/index-abc123.js", revision: null },
  { url: "assets/index-def456.css", revision: null },
  { url: WASM_PATH, revision: null },
  { url: "rules/blok-iv1.json", revision: "rev-rules-1" },
  { url: "assets/icons/icon-192.png", revision: "rev-i192" },
  { url: "assets/icons/icon-512.png", revision: "rev-i512" },
  { url: "assets/icons/icon-maskable-512.png", revision: "rev-im512" },
  { url: "assets/icons/apple-touch-icon.png", revision: "rev-apple" },
  { url: "assets/icons/favicon.ico", revision: "rev-fav" },
];

const urlOf = (req: string | { url: string }) => (typeof req === "string" ? req : req.url);

function makeCaches(fetchImpl: (req: string | Request) => Promise<Response>) {
  const stores = new Map<string, ReturnType<typeof makeCache>>();
  const makeCache = () => {
    const entries = new Map<string, Response>();
    const find = (req: string | Request, { ignoreSearch = false }: { ignoreSearch?: boolean } = {}) => {
      const strip = (u: string) => (ignoreSearch ? u.split("?")[0] : u);
      return [...entries.keys()].find((key) => strip(key) === strip(urlOf(req)));
    };
    const cache = {
      async match(req: string | Request, options?: { ignoreSearch?: boolean }) {
        const key = find(req, options);
        return key === undefined ? undefined : entries.get(key)!.clone();
      },
      async put(req: string | Request, res: Response) {
        entries.set(urlOf(req), res);
      },
      async add(req: string | Request) {
        await cache.addAll([req]);
      },
      async addAll(reqs: Iterable<string | Request>) {
        const list = [...reqs];
        const responses = await Promise.all(
          list.map(async (req) => {
            const res = await fetchImpl(req);
            if (!res.ok) throw new TypeError(`HTTP ${res.status} ${urlOf(req)}`);
            return res;
          }),
        );
        list.forEach((req, i) => entries.set(urlOf(req), responses[i]));
      },
      async keys() {
        return [...entries.keys()].map((url) => ({ url }));
      },
      async delete(req: string | Request) {
        return entries.delete(urlOf(req));
      },
    };
    return cache;
  };
  return {
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, makeCache());
      return stores.get(name)!;
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      return stores.delete(name);
    },
  };
}

function respond(url: string, body: string, init?: ResponseInit) {
  const res = new Response(body, init);
  const type = url.startsWith(new URL(SCOPE).origin) ? "basic" : "cors";
  Object.defineProperty(res, "type", { value: type });
  return res;
}

const versioned = (version: string) => async (req: string | Request) => respond(urlOf(req), `${version} ${urlOf(req)}`);

function typed(type: string, body: string, init?: ResponseInit) {
  const res = new Response(body, init);
  Object.defineProperty(res, "type", { value: type });
  return res;
}

function loadServiceWorker({
  scope = SCOPE,
  fetchImpl = versioned("v1"),
  manifest = DEFAULT_MANIFEST,
}: {
  scope?: string;
  fetchImpl?: (req: string | Request) => Promise<Response>;
  manifest?: Array<string | { url: string; revision: string | null }>;
} = {}) {
  const tsSource = fs.readFileSync(path.join(ROOT, "src/pwa/sw.ts"), "utf8");
  const jsSource = stripTypeScriptTypes(tsSource);
  const handlers = new Map<string, (event: unknown) => void>();
  const calls: Array<{ url: string; mode?: string; init?: RequestInit }> = [];
  let claimed = 0;
  let skipped = 0;
  let currentFetch = fetchImpl;

  const fetchFake = (req: string | Request, init?: RequestInit) => {
    calls.push({ url: urlOf(req), mode: typeof req === "string" ? undefined : req.mode, init });
    return currentFetch(req);
  };
  const cachesFake = makeCaches(fetchFake);
  const self = {
    __WB_MANIFEST: manifest,
    addEventListener: (type: string, handler: (event: unknown) => void) => handlers.set(type, handler),
    registration: { scope },
    clients: {
      claim: async () => {
        claimed++;
      },
    },
    skipWaiting: async () => {
      skipped++;
    },
  };

  vm.runInNewContext(jsSource, {
    self,
    caches: cachesFake,
    fetch: fetchFake,
    Request,
    Response,
    URL,
    Promise,
    Set,
    Map,
    console,
  });

  async function lifecycle(type: string) {
    const waits: Array<Promise<unknown>> = [];
    handlers.get(type)?.({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  }

  return {
    cachesFake,
    calls,
    claimed: () => claimed,
    skipped: () => skipped,
    setFetch: (impl: (req: string | Request) => Promise<Response>) => {
      currentFetch = impl;
    },
    install: () => lifecycle("install"),
    activate: () => lifecycle("activate"),
    async dispatchMessage(data: unknown, { withPort = true } = {}) {
      const replies: unknown[] = [];
      const waits: Array<Promise<unknown>> = [];
      const ports = withPort
        ? [{ postMessage: (message: unknown) => replies.push(JSON.parse(JSON.stringify(message))) }]
        : [];
      handlers.get("message")?.({ data, ports, waitUntil: (p: Promise<unknown>) => waits.push(p) });
      await Promise.all(waits);
      return { replies, waits };
    },
    async dispatchFetch(req: string | { url: string; method: string; mode: string }) {
      const request = typeof req === "string" ? { url: req, method: "GET", mode: "cors" } : req;
      const waits: Array<Promise<unknown>> = [];
      let responded: Promise<Response> | undefined;
      handlers.get("fetch")?.({
        request,
        respondWith: (p: Promise<Response>) => {
          responded = p;
        },
        waitUntil: (p: Promise<unknown>) => waits.push(p),
      });
      const intercepted = responded !== undefined;
      return { intercepted, response: intercepted ? await responded : undefined, waits };
    },
  };
}

const shellCacheName = async (sw: ReturnType<typeof loadServiceWorker>) =>
  (await sw.cachesFake.keys()).find((n) => n.startsWith("spkrt-shell-"));

async function cachedText(sw: ReturnType<typeof loadServiceWorker>, url: string) {
  const name = await shellCacheName(sw);
  if (!name) return undefined;
  const cache = await sw.cachesFake.open(name);
  const res = await cache.match(url);
  return res ? res.text() : undefined;
}

test("1 precache menyimpan self.__WB_MANIFEST saja, tanpa URL CDN, ke spkrt-shell-<hash>", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  const cacheName = await shellCacheName(sw);
  assert.ok(cacheName, "cache spkrt-shell-<hash> harus dibuat");
  assert.match(cacheName, /^spkrt-shell-[a-z0-9]+$/i);
  assert.notEqual(cacheName, "spkrt-shell-v14");

  const fetched = new Set(sw.calls.map((c) => c.url));
  for (const entry of DEFAULT_MANIFEST) {
    const href = new URL(typeof entry === "string" ? entry : entry.url, SCOPE).href;
    assert.ok(fetched.has(href), `belum di-precache: ${href}`);
  }
  assert.equal(sw.calls.length, DEFAULT_MANIFEST.length, "precache hanya berisi entri manifest");
  for (const { url } of sw.calls) {
    assert.equal(new URL(url).origin, new URL(SCOPE).origin, `tidak boleh precache origin asing: ${url}`);
  }
  for (const { url } of sw.calls) {
    assert.ok(!new URL(url).pathname.startsWith("/app/data/"), `tidak boleh precache data: ${url}`);
  }

  // Perubahan daftar precache menghasilkan hash cache yang berbeda.
  const sw2 = loadServiceWorker({
    manifest: [...DEFAULT_MANIFEST, { url: "assets/extra-999.js", revision: null }],
  });
  await sw2.install();
  const cacheName2 = await shellCacheName(sw2);
  assert.ok(cacheName2 && cacheName2 !== cacheName, "perubahan manifest harus mengubah hash nama cache");
});

test("8 data/jadwal.json di-precache dan tersaji offline; berkas data/ lain tidak dicegat (T-079)", async () => {
  const sw = loadServiceWorker({ manifest: [...DEFAULT_MANIFEST, { url: "data/jadwal.json", revision: "rev-jadwal" }] });
  await sw.install();
  sw.setFetch(() => Promise.reject(new TypeError("offline")));
  const url = `${SCOPE}data/jadwal.json`;
  const jadwal = await sw.dispatchFetch(url);
  assert.equal(jadwal.intercepted, true);
  assert.equal(await jadwal.response!.text(), `v1 ${url}`);
  for (const lain of ["data/hierarchy.json", "data/master-komoditas.sqlite", "data/jadwal.json.bak"]) {
    assert.equal((await sw.dispatchFetch(`${SCOPE}${lain}`)).intercepted, false, lain);
  }
});

test("9 konfigurasi precache hanya mengecualikan data/ selain jadwal.json (T-079)", () => {
  const config = fs.readFileSync(path.join(ROOT, "vite.config.ts"), "utf8");
  assert.match(config, /entry\.url === 'data\/jadwal\.json'/);
  assert.doesNotMatch(config, /'data\/(\*\*|!)/);
});

test("2 install gagal bila satu aset precache gagal diambil (atomik)", async () => {
  const ok = versioned("v1");
  const sw = loadServiceWorker({
    fetchImpl: (req) => (urlOf(req).endsWith("rules/blok-iv1.json") ? Promise.reject(new TypeError("putus")) : ok(req)),
  });
  await assert.rejects(sw.install(), /putus/);
});

test("3 aktivasi menghapus spkrt-shell-v14 dan menyisakan spkrt-data-v1", async () => {
  const sw = loadServiceWorker();
  for (const name of ["spkrt-shell-v14", "spkrt-shell-lama", "spkrt-data-v1", "lain"]) {
    await sw.cachesFake.open(name);
  }
  const before = new Set(await sw.cachesFake.keys());
  await sw.install();
  const created = (await sw.cachesFake.keys()).filter((n) => !before.has(n));
  assert.equal(created.length, 1);
  const active = created[0];
  assert.ok(active.startsWith("spkrt-shell-") && active !== "spkrt-shell-v14");
  await sw.activate();
  const keys = await sw.cachesFake.keys();
  assert.deepEqual(keys.sort(), [active, "lain", "spkrt-data-v1"].sort());
  assert.ok(!keys.includes("spkrt-shell-v14"));
  assert.equal(sw.claimed(), 1);
});

test("4 ./data/x.sqlite, bukan-GET, sw.js, api.github.com, generativelanguage.googleapis.com, dan origin asing tidak dicegat", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  const requests = [
    `${SCOPE}data/x.sqlite`,
    `${SCOPE}data/hierarchy.json`,
    `${SCOPE}data/master-komoditas.sqlite`,
    { url: `${SCOPE}assets/index-abc123.js`, method: "POST", mode: "cors" },
    `${SCOPE}sw.js`,
    "https://api.github.com/repos/pabrik-angka/spkrt-toolkit/releases/latest",
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    "https://example.com/x.js",
    "https://cdn.jsdelivr.net/npm/lain@1/x.js",
    `${SQLITE_DIR}sqlite3.mjs`,
    `${SQLITE_DIR}sqlite3.wasm`,
  ];
  for (const request of requests) {
    const { intercepted } = await sw.dispatchFetch(request);
    assert.equal(intercepted, false, urlOf(request));
  }
});

test("5 shell lokal dan navigasi disajikan dari cache tanpa revalidasi; miss hanya menyimpan ok dan basic", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  sw.setFetch(versioned("v2"));
  const asset = `${SCOPE}assets/index-abc123.js`;
  const before = sw.calls.length;
  const first = await sw.dispatchFetch(asset);
  assert.equal(first.intercepted, true);
  assert.equal(await first.response!.text(), `v1 ${asset}`);
  await Promise.all(first.waits);
  assert.equal(first.waits.length, 0);
  assert.equal(sw.calls.length, before);

  // Navigasi offline -> index.html dari cache.
  sw.setFetch(() => Promise.reject(new TypeError("offline")));
  for (const navUrl of [`${SCOPE}?sw=1`, `${SCOPE}index.html?x=1`, `${SCOPE}`]) {
    const nav = await sw.dispatchFetch({ url: navUrl, method: "GET", mode: "navigate" });
    assert.equal(nav.intercepted, true, navUrl);
    assert.equal(await nav.response!.text(), `v1 ${SCOPE}index.html`);
  }

  // Miss ok+basic disimpan; non-ok dan non-basic tidak disimpan.
  sw.setFetch(versioned("v2"));
  const baru = `${SCOPE}assets/baru.js`;
  const miss = await sw.dispatchFetch(baru);
  assert.equal(await miss.response!.text(), `v2 ${baru}`);
  assert.equal(await cachedText(sw, baru), `v2 ${baru}`);

  for (const [label, make] of [
    ["non-ok", () => typed("basic", "galat", { status: 500 })],
    ["non-basic", () => typed("cors", "lintas")],
  ] as const) {
    sw.setFetch(async () => make());
    const missPath = `${SCOPE}assets/${label}.js`;
    const missed = await sw.dispatchFetch(missPath);
    await Promise.all(missed.waits);
    assert.equal(await cachedText(sw, missPath), undefined, label);
  }
});

test("6 wasm sqlite dari manifest disajikan cache-first dan tidak menyimpan respons non-ok", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  sw.setFetch(versioned("v2"));
  let before = sw.calls.length;
  const url = `${SCOPE}${WASM_PATH}`;
  const wasm = await sw.dispatchFetch(url);
  assert.equal(wasm.intercepted, true);
  assert.equal(await wasm.response!.text(), `v1 ${url}`);
  assert.equal(sw.calls.length, before);

  const child = `${SCOPE}assets/sqlite3-contoh.js`;
  before = sw.calls.length;
  const first = await sw.dispatchFetch(child);
  assert.equal(first.intercepted, true);
  assert.equal(sw.calls.length, before + 1);
  const second = await sw.dispatchFetch(child);
  assert.equal(await second.response!.text(), `v2 ${child}`);
  assert.equal(sw.calls.length, before + 1);

  const gagal = `${SCOPE}assets/sqlite3-gagal.wasm`;
  sw.setFetch(async (req) => respond(urlOf(req), "galat", { status: 503 }));
  const bad = await sw.dispatchFetch(gagal);
  assert.equal(bad.response!.status, 503);
  assert.equal(await cachedText(sw, gagal), undefined);
});

test("7 refresh-shell membalas ok false dan skip-waiting hanya lewat pesan", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  await sw.activate();
  assert.equal(sw.skipped(), 0, "install/activate tidak boleh memanggil skipWaiting sendiri");

  const { replies } = await sw.dispatchMessage({ type: "refresh-shell" });
  assert.deepEqual(replies, [{ ok: false }]);
  await assert.doesNotReject(sw.dispatchMessage({ type: "refresh-shell" }, { withPort: false }));

  for (const data of [{ type: "lain" }, {}, null, undefined, "teks"]) {
    const res = await sw.dispatchMessage(data);
    assert.deepEqual(res.replies, []);
  }
  assert.equal(sw.skipped(), 0);

  await sw.dispatchMessage({ type: "skip-waiting" });
  assert.equal(sw.skipped(), 1);
});
