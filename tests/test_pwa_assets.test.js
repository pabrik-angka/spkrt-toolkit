// T-010 (D-026): kontrak aset PWA dan perilaku sw.js (dimuat di node:vm dengan Cache API palsu).
// Semua berkas dibaca di dalam test/helper agar fase merah gagal per test, bukan saat impor.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SCOPE = "https://example.test/app/";
const SQLITE_DIR = "https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/";
const CDN_URLS = [
  "https://cdn.jsdelivr.net/npm/daisyui@5",
  "https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4",
  `${SQLITE_DIR}sqlite3.mjs`,
  `${SQLITE_DIR}sqlite3.wasm`,
];

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const urlOf = (req) => (typeof req === "string" ? req : req.url);

function makeCaches(fetchImpl) {
  const stores = new Map();
  const makeCache = () => {
    const entries = new Map();
    const find = (req, { ignoreSearch = false } = {}) => {
      const strip = (u) => (ignoreSearch ? u.split("?")[0] : u);
      return [...entries.keys()].find((key) => strip(key) === strip(urlOf(req)));
    };
    const cache = {
      async match(req, options) {
        const key = find(req, options);
        return key === undefined ? undefined : entries.get(key).clone();
      },
      async put(req, res) {
        entries.set(urlOf(req), res);
      },
      async add(req) {
        await cache.addAll([req]);
      },
      // Atomik seperti Cache.addAll asli: tidak ada yang disimpan bila satu saja gagal.
      async addAll(reqs) {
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
      async delete(req) {
        return entries.delete(urlOf(req));
      },
    };
    return cache;
  };
  return {
    async open(name) {
      if (!stores.has(name)) stores.set(name, makeCache());
      return stores.get(name);
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name) {
      return stores.delete(name);
    },
  };
}

// Respons jaringan palsu; `type` ditiru seperti browser (basic untuk same-origin).
function respond(url, body, init) {
  const res = new Response(body, init);
  const type = url.startsWith(new URL(SCOPE).origin) ? "basic" : "cors";
  Object.defineProperty(res, "type", { value: type });
  return res;
}

const versioned = (version) => async (req) => respond(urlOf(req), `${version} ${urlOf(req)}`);

// Respons dengan `type` dipaksa (mis. "cors" untuk redirect lintas-origin) agar cek `type === "basic"` teruji.
function typed(type, body, init) {
  const res = new Response(body, init);
  Object.defineProperty(res, "type", { value: type });
  return res;
}

function loadServiceWorker({ scope = SCOPE, fetchImpl = versioned("v1") } = {}) {
  const source = read("sw.js");
  const handlers = new Map();
  const calls = [];
  let claimed = 0;
  let currentFetch = fetchImpl;
  const fetchFake = (req, init) => {
    calls.push({ url: urlOf(req), mode: typeof req === "string" ? undefined : req.mode, init });
    return currentFetch(req, init);
  };
  const cachesFake = makeCaches(fetchFake);
  const self = {
    addEventListener: (type, handler) => handlers.set(type, handler),
    registration: { scope },
    clients: {
      claim: async () => {
        claimed++;
      },
    },
  };
  vm.runInNewContext(source, {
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

  async function lifecycle(type) {
    const waits = [];
    handlers.get(type)({ waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
  }

  return {
    cachesFake,
    calls,
    claimed: () => claimed,
    setFetch: (impl) => {
      currentFetch = impl;
    },
    install: () => lifecycle("install"),
    activate: () => lifecycle("activate"),
    async dispatchFetch(req) {
      const request = typeof req === "string" ? { url: req, method: "GET", mode: "cors" } : req;
      const waits = [];
      let responded;
      handlers.get("fetch")({
        request,
        respondWith: (p) => {
          responded = p;
        },
        waitUntil: (p) => waits.push(p),
      });
      const intercepted = responded !== undefined;
      return { intercepted, response: intercepted ? await responded : undefined, waits };
    },
  };
}

const shellCacheName = async (sw) => (await sw.cachesFake.keys()).find((n) => n.startsWith("spkrt-shell-"));

async function cachedText(sw, url) {
  const cache = await sw.cachesFake.open(await shellCacheName(sw));
  const res = await cache.match(url);
  return res ? res.text() : undefined;
}

/** Closure impor relatif dan new URL(..., import.meta.url) mulai dari entry (path repo-relatif). */
function importClosure(entry) {
  const seen = new Set();
  const queue = [entry];
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!file.endsWith(".js")) continue;
    const source = read(file);
    const patterns = [
      /^\s*(?:import|export)\b[^;'"]*?\bfrom\s*["'](\.{1,2}\/[^"']+)["']/gm,
      /new URL\(\s*["'](\.{1,2}\/[^"']+)["']\s*,\s*import\.meta\.url/g,
    ];
    for (const pattern of patterns) {
      for (const [, spec] of source.matchAll(pattern)) queue.push(path.posix.join(path.posix.dirname(file), spec));
    }
  }
  return seen;
}

test("1 manifest.json memenuhi kontrak PWA", () => {
  const manifest = JSON.parse(read("manifest.json"));
  assert.equal(manifest.name, "SPKRT Toolkit");
  assert.match(manifest.short_name, /SPKRT/);
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.lang, "id");
  assert.equal(manifest.background_color, "#ffffff");
  assert.equal(manifest.theme_color, "#ffffff");
  assert.ok(manifest.icons.length > 0);
  for (const icon of manifest.icons) {
    assert.doesNotMatch(icon.src, /^(\/|http)/);
    assert.ok(exists(icon.src), icon.src);
  }
  assert.equal(manifest.icons[0].type, "image/svg+xml");
  assert.equal(manifest.icons[0].sizes, "any");
});

test("2 index.html dan js/app.js memakai path relatif, tema corporate terang, dan modul app.js", () => {
  const html = read("index.html");
  assert.match(html, /lang="id"/);
  assert.match(html, /data-theme="corporate"/);
  assert.match(html, /<meta name="color-scheme" content="light">/);
  assert.match(html, /<title>SPKRT Toolkit<\/title>/);
  assert.match(html, /href="\.\/manifest\.json"/);
  assert.match(html, /<script type="module" src="\.\/js\/app\.js">/);
  assert.doesNotMatch(html, /(href|src)="\/[^\/]/);
  const app = read("js/app.js");
  assert.ok(app.includes('"./sw.js"'));
  assert.ok(app.includes("updateViaCache"));
  assert.ok(!app.includes('"/sw.js"'));
});

test("3 precache mencakup closure impor shell dan ikon yang dirujuk new URL", async () => {
  const files = importClosure("js/app.js");
  for (const extra of ["index.html", "manifest.json", "css/app.css", "assets/icon.svg"]) files.add(extra);
  for (const guard of [
    "js/db-worker.js",
    "pages/search/controller.js",
    "pages/search/highlight.js",
    "assets/icons/camera.png",
    "assets/icons/search.png",
  ]) {
    assert.ok(files.has(guard), `penelusur melewatkan ${guard}`);
  }
  const sw = loadServiceWorker();
  await sw.install();
  const fetched = new Set(sw.calls.map((c) => c.url));
  for (const file of files) {
    assert.ok(exists(file), `tidak ada di disk: ${file}`);
    assert.ok(fetched.has(new URL(file, SCOPE).href), `belum di-precache: ${file}`);
  }
});

test("4 precache memuat 4 URL CDN ter-pin yang dipakai index.html dan db-worker.js", async () => {
  const used = new Set();
  for (const [, url] of read("index.html").matchAll(/(?:href|src)="(https:\/\/cdn\.jsdelivr\.net\/[^"]+)"/g)) {
    used.add(url);
  }
  for (const [, url] of read("js/db-worker.js").matchAll(/^\s*import\b[^;'"]*?\bfrom\s*["'](https:\/\/[^"']+)["']/gm)) {
    used.add(url);
    if (url.endsWith("sqlite3.mjs")) used.add(new URL("sqlite3.wasm", url).href);
  }
  assert.deepEqual([...used].sort(), [...CDN_URLS].sort());
  const sw = loadServiceWorker();
  await sw.install();
  for (const url of CDN_URLS) {
    const call = sw.calls.find((c) => c.url === url);
    assert.ok(call, `belum di-precache: ${url}`);
    assert.equal(call.mode, "cors", url);
  }
});

test("5 precache tidak memuat apa pun di ./data/", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  assert.ok(sw.calls.length > 0);
  for (const { url } of sw.calls) assert.ok(!new URL(url).pathname.startsWith("/app/data/"), url);
});

test("6 install gagal bila satu aset precache gagal diambil", async () => {
  const ok = versioned("v1");
  const sw = loadServiceWorker({
    fetchImpl: (req) => (urlOf(req).endsWith("css/app.css") ? Promise.reject(new TypeError("putus")) : ok(req)),
  });
  await assert.rejects(sw.install(), /putus/);
});

test("7 sw tidak mencegat data, bukan-GET, sw.js, dan lintas-origin asing", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  const requests = [
    `${SCOPE}data/hierarchy.json`,
    `${SCOPE}data/master-komoditas.sqlite`,
    { url: `${SCOPE}js/app.js`, method: "POST", mode: "cors" },
    `${SCOPE}sw.js`,
    "https://example.com/x.js",
    "https://cdn.jsdelivr.net/npm/lain@1/x.js",
  ];
  for (const request of requests) {
    const { intercepted } = await sw.dispatchFetch(request);
    assert.equal(intercepted, false, urlOf(request));
  }
});

test("8 shell lokal: cache dulu, revalidasi di latar belakang memperbarui cache", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  sw.setFetch(versioned("v2"));
  const css = `${SCOPE}css/app.css`;
  const first = await sw.dispatchFetch(css);
  assert.equal(first.intercepted, true);
  assert.equal(await first.response.text(), `v1 ${css}`);
  await Promise.all(first.waits);
  assert.equal(await cachedText(sw, css), `v2 ${css}`);
  // Revalidasi harus melewati cache HTTP; tanpa itu GitHub Pages bisa menahan shell lama.
  const revalidation = sw.calls.filter((c) => c.url === css).at(-1);
  assert.equal(revalidation.init?.cache, "no-cache");

  const baru = `${SCOPE}js/baru.js`;
  const miss = await sw.dispatchFetch(baru);
  assert.equal(await miss.response.text(), `v2 ${baru}`);
  assert.equal(await cachedText(sw, baru), `v2 ${baru}`);

  // Hanya respons ok dan basic yang boleh disimpan, baik lewat revalidasi maupun jalur miss.
  for (const [label, make] of [
    ["non-ok", () => typed("basic", "galat", { status: 500 })],
    ["non-basic", () => typed("cors", "lintas")],
  ]) {
    sw.setFetch(async () => make());
    const revalidated = await sw.dispatchFetch(css);
    assert.equal(await revalidated.response.text(), `v2 ${css}`, label);
    await Promise.all(revalidated.waits);
    assert.equal(await cachedText(sw, css), `v2 ${css}`, `revalidasi ${label} menimpa cache`);
    const tidakAda = `${SCOPE}js/${label}.js`;
    const missed = await sw.dispatchFetch(tidakAda);
    await Promise.all(missed.waits);
    assert.equal(await cachedText(sw, tidakAda), undefined, `jalur miss ${label} masuk cache`);
  }
});

test("9 CDN: cache dulu tanpa revalidasi; anak berkas sqlite-wasm ter-pin di-cache saat runtime", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  let before = sw.calls.length;
  const wasm = await sw.dispatchFetch(`${SQLITE_DIR}sqlite3.wasm`);
  assert.equal(wasm.intercepted, true);
  await Promise.all(wasm.waits);
  assert.equal(sw.calls.length, before);

  const child = `${SQLITE_DIR}sqlite3-contoh.js`;
  before = sw.calls.length;
  const first = await sw.dispatchFetch(child);
  assert.equal(first.intercepted, true);
  assert.equal(sw.calls.length, before + 1);
  const second = await sw.dispatchFetch(child);
  assert.equal(await second.response.text(), `v1 ${child}`);
  assert.equal(sw.calls.length, before + 1);

  // Respons CDN non-ok tidak boleh di-cache: cache-first tanpa revalidasi akan menahannya sampai SHELL_VERSION naik.
  const gagal = `${SQLITE_DIR}sqlite3-gagal.js`;
  sw.setFetch(async (req) => respond(urlOf(req), "galat", { status: 503 }));
  const bad = await sw.dispatchFetch(gagal);
  assert.equal(bad.response.status, 503);
  assert.equal(await cachedText(sw, gagal), undefined);
  sw.setFetch(versioned("v1"));
  const retry = await sw.dispatchFetch(gagal);
  assert.equal(await retry.response.text(), `v1 ${gagal}`);
});

test("10 navigasi menyajikan index.html dari cache, termasuk dengan query", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  sw.setFetch(() => Promise.reject(new TypeError("offline")));
  for (const url of [`${SCOPE}?sw=1`, `${SCOPE}index.html?x=1`]) {
    const { intercepted, response, waits } = await sw.dispatchFetch({ url, method: "GET", mode: "navigate" });
    assert.equal(intercepted, true, url);
    assert.equal(await response.text(), `v1 ${SCOPE}index.html`);
    await Promise.all(waits);
  }
});

test("11 activate menghapus cache spkrt-shell lama tetapi tidak menyentuh cache lain", async () => {
  const sw = loadServiceWorker();
  for (const name of ["spkrt-shell-lama", "spkrt-data-v1", "lain"]) await sw.cachesFake.open(name);
  await sw.install();
  const active = (await sw.cachesFake.keys()).find((n) => n.startsWith("spkrt-shell-") && n !== "spkrt-shell-lama");
  await sw.activate();
  assert.deepEqual((await sw.cachesFake.keys()).sort(), [active, "lain", "spkrt-data-v1"].sort());
  assert.equal(sw.claimed(), 1);
});
