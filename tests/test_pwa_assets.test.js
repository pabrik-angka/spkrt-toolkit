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
  "https://cdn.jsdelivr.net/npm/daisyui@5/themes.css",
  "https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4",
  `${SQLITE_DIR}sqlite3.mjs`,
  `${SQLITE_DIR}sqlite3.wasm`,
];

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const urlOf = (req) => (typeof req === "string" ? req : req.url);

/** Dimensi PNG dari header; melempar bila tanda tangan PNG salah (D-027 butir 4). */
function pngSize(buffer) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(signature)) throw new Error("bukan PNG");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}
const readBinary = (rel) => fs.readFileSync(path.join(ROOT, rel));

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
  let skipped = 0;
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
    // T-029 (D-045): skipWaiting hanya boleh dipanggil lewat pesan "skip-waiting", tidak otomatis.
    skipWaiting: async () => {
      skipped++;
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
    skipped: () => skipped,
    setFetch: (impl) => {
      currentFetch = impl;
    },
    install: () => lifecycle("install"),
    activate: () => lifecycle("activate"),
    // Pesan dari halaman; balasan lewat port pertama (seperti MessageChannel asli).
    async dispatchMessage(data, { withPort = true } = {}) {
      const replies = [];
      const waits = [];
      const ports = withPort
        ? [{ postMessage: (message) => replies.push(JSON.parse(JSON.stringify(message))) }]
        : [];
      handlers.get("message")({ data, ports, waitUntil: (p) => waits.push(p) });
      await Promise.all(waits);
      return { replies, waits };
    },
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
  assert.equal(manifest.icons.length, 3);
  assert.deepEqual(
    manifest.icons.map((icon) => icon.src),
    ["./assets/icons/icon-192.png", "./assets/icons/icon-512.png", "./assets/icons/icon-maskable-512.png"],
  );
  assert.deepEqual(
    manifest.icons.map((icon) => icon.type),
    ["image/png", "image/png", "image/png"],
  );
  assert.deepEqual(
    manifest.icons.map((icon) => icon.purpose),
    ["any", "any", "maskable"],
  );
  assert.deepEqual(
    manifest.icons.map((icon) => icon.sizes),
    ["192x192", "512x512", "512x512"],
  );
  for (const icon of manifest.icons) {
    assert.doesNotMatch(icon.src, /^(\/|http)/);
    assert.ok(exists(icon.src), icon.src);
    const { width, height } = pngSize(readBinary(icon.src));
    assert.equal(icon.sizes, `${width}x${height}`, `sizes tidak sama dengan piksel asli: ${icon.src}`);
  }
});

test("2 index.html dan js/app.js memakai path relatif, cadangan tema corporate, themes.css, tombol bulat, theme-controller, dan modul app.js", () => {
  const html = read("index.html");
  assert.match(html, /lang="id"/);
  assert.match(html, /data-theme="corporate"/);
  assert.match(html, /<meta name="color-scheme" content="light">/);
  assert.match(html, /<title>SPKRT Toolkit<\/title>/);
  assert.match(html, /href="\.\/manifest\.json"/);
  assert.match(html, /href="https:\/\/cdn\.jsdelivr\.net\/npm\/daisyui@5\/themes\.css"/);
  assert.match(html, /data-role="update-button"[^>]*class="[^"]*\bbtn-circle\b/);
  assert.match(html, /<input[^>]*type="checkbox"[^>]*class="[^"]*\btheme-controller\b[^"]*"[^>]*value="sunset"/);
  assert.match(html, /<script type="module" src="\.\/js\/app\.js">/);
  assert.doesNotMatch(html, /(href|src)="\/[^\/]/);
  assert.match(html, /<link rel="icon" href="\.\/assets\/icons\/favicon\.ico"/);
  assert.match(html, /<link rel="apple-touch-icon" href="\.\/assets\/icons\/apple-touch-icon\.png">/);
  assert.ok(!html.includes("icon.svg"), "index.html masih merujuk icon.svg");
  assert.ok(!read("manifest.json").includes("icon.svg"), "manifest.json masih merujuk icon.svg");
  assert.ok(!read("sw.js").includes("icon.svg"), "sw.js masih merujuk icon.svg");
  const app = read("js/app.js");
  assert.ok(app.includes('"./sw.js"'));
  assert.ok(app.includes("updateViaCache"));
  assert.ok(!app.includes('"/sw.js"'));
});

test("3 precache mencakup closure impor shell dan ikon yang dirujuk new URL", async () => {
  const files = importClosure("js/app.js");
  for (const extra of [
    "index.html",
    "manifest.json",
    "css/app.css",
    "assets/icons/icon-192.png",
    "assets/icons/icon-512.png",
    "assets/icons/icon-maskable-512.png",
    "assets/icons/apple-touch-icon.png",
    "assets/icons/favicon.ico",
    "rules/blok-iv1.json",
  ]) {
    files.add(extra);
  }
  assert.ok(!files.has("assets/icon.svg"), "himpunan precache tidak boleh memuat assets/icon.svg");
  // Semua ikon yang dirujuk manifest dan kepala index.html wajib ada di himpunan precache.
  const manifestIcons = JSON.parse(read("manifest.json")).icons.map((icon) => path.posix.normalize(icon.src));
  const headIcons = [...read("index.html").matchAll(/<link rel="(?:icon|apple-touch-icon)" href="([^"]+)"/g)].map(
    ([, href]) => path.posix.normalize(href),
  );
  assert.ok(manifestIcons.length > 0 && headIcons.length === 2);
  for (const icon of [...manifestIcons, ...headIcons]) {
    assert.ok(files.has(icon), `ikon dirujuk tetapi tidak di himpunan precache: ${icon}`);
  }
  for (const guard of [
    "js/db-worker.js",
    "js/app-update.js",
    "pages/search/controller.js",
    "pages/search/highlight.js",
    "pages/search/rank.js",
    "assets/icons/camera.png",
    "assets/icons/search.png",
    "pages/lembar/art-model.js",
    "pages/lembar/rules.js",
    "pages/lembar/rt-store.js",
    "pages/lembar/transfer.js",
    "pages/lembar/dokumen-s.js",
    "rules/blok-iv1.json",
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

test("4 precache memuat 5 URL CDN ter-pin yang dipakai index.html dan db-worker.js", async () => {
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
    // T-029: cek versi rilis harus langsung ke jaringan, tanpa dicegat atau di-cache.
    "https://api.github.com/repos/pabrik-angka/spkrt-toolkit/releases/latest",
  ];
  for (const request of requests) {
    const { intercepted } = await sw.dispatchFetch(request);
    assert.equal(intercepted, false, urlOf(request));
  }
});

test("13 sw tidak mencegat Gemini", async () => {
  const gemini = loadServiceWorker();
  await gemini.install();
  assert.equal((await gemini.dispatchFetch("https://generativelanguage.googleapis.com/")).intercepted, false);
});

test("8 shell lokal: disajikan dari cache tanpa fetch revalidasi (D-045 butir 3)", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  sw.setFetch(versioned("v2"));
  const css = `${SCOPE}css/app.css`;
  const before = sw.calls.length;
  const first = await sw.dispatchFetch(css);
  assert.equal(first.intercepted, true);
  assert.equal(await first.response.text(), `v1 ${css}`);
  await Promise.all(first.waits);
  assert.equal(first.waits.length, 0, "tidak boleh ada pekerjaan latar belakang (revalidasi)");
  assert.equal(sw.calls.length, before, "berkas ter-cache disajikan tanpa fetch ke jaringan");
  assert.equal(await cachedText(sw, css), `v1 ${css}`, "cache tidak boleh berubah oleh permintaan biasa");
  // Navigasi juga: index.html tetap versi lama sampai tombol update atau sw.js berubah.
  const nav = await sw.dispatchFetch({ url: `${SCOPE}?x=1`, method: "GET", mode: "navigate" });
  assert.equal(await nav.response.text(), `v1 ${SCOPE}index.html`);
  assert.equal(sw.calls.length, before);

  // Jalur miss (berkas belum ada di cache) tetap mengambil dari jaringan dan menyimpannya.
  const baru = `${SCOPE}js/baru.js`;
  const miss = await sw.dispatchFetch(baru);
  assert.equal(await miss.response.text(), `v2 ${baru}`);
  assert.equal(await cachedText(sw, baru), `v2 ${baru}`);

  // Hanya respons ok dan basic yang boleh disimpan lewat jalur miss.
  for (const [label, make] of [
    ["non-ok", () => typed("basic", "galat", { status: 500 })],
    ["non-basic", () => typed("cors", "lintas")],
  ]) {
    sw.setFetch(async () => make());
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
  for (const name of ["spkrt-shell-lama", "spkrt-shell-v1", "spkrt-data-v1", "lain"]) await sw.cachesFake.open(name);
  const before = new Set(await sw.cachesFake.keys());
  await sw.install();
  // SHELL_VERSION harus naik dari v1: install membuat cache shell BARU, bukan memakai ulang nama spkrt-shell-v1.
  const created = (await sw.cachesFake.keys()).filter((n) => !before.has(n));
  assert.equal(created.length, 1, "install harus membuat satu cache shell baru (SHELL_VERSION bukan v1)");
  const active = created[0];
  assert.ok(active.startsWith("spkrt-shell-"));
  assert.notEqual(active, "spkrt-shell-v1");
  await sw.activate();
  assert.deepEqual((await sw.cachesFake.keys()).sort(), [active, "lain", "spkrt-data-v1"].sort());
  assert.ok(!(await sw.cachesFake.keys()).includes("spkrt-shell-v1"), "spkrt-shell-v1 harus terhapus");
  assert.equal(sw.claimed(), 1);
});

test("12 ikon PNG dan ICO sah: dimensi, tanda tangan, dan kepala", () => {
  const sizes = { "icon-192.png": 192, "icon-512.png": 512, "icon-maskable-512.png": 512 };
  for (const [file, side] of Object.entries(sizes)) {
    const { width, height } = pngSize(readBinary(`assets/icons/${file}`));
    assert.deepEqual([width, height], [side, side], file);
  }
  const apple = pngSize(readBinary("assets/icons/apple-touch-icon.png"));
  assert.equal(apple.width, apple.height, "apple-touch-icon harus persegi");
  assert.ok(apple.width >= 180, `apple-touch-icon terlalu kecil: ${apple.width}`);
  const ico = readBinary("assets/icons/favicon.ico");
  assert.deepEqual([...ico.subarray(0, 4)], [0x00, 0x00, 0x01, 0x00], "kepala ICO salah");
  assert.ok(ico.readUInt16LE(4) >= 1, "ICO tanpa gambar");
});

// ---------- T-029 (D-045): update aplikasi lewat pesan ----------

async function shellState(sw) {
  const cache = await sw.cachesFake.open(await shellCacheName(sw));
  const urls = (await cache.keys()).map((key) => key.url);
  const local = urls.filter((url) => url.startsWith(SCOPE));
  const texts = new Map();
  for (const url of urls) texts.set(url, await cachedText(sw, url));
  return { cache, urls, local, texts };
}

test("14 refresh-shell sukses mengganti semua berkas lokal dengan cache reload dan membalas ok true", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  const { local, urls: urlsBefore } = await shellState(sw);
  assert.ok(local.length >= 37, `berkas lokal ter-precache terlalu sedikit: ${local.length}`);
  sw.setFetch(versioned("v2"));
  const before = sw.calls.length;
  const { replies } = await sw.dispatchMessage({ type: "refresh-shell" });
  assert.deepEqual(replies, [{ ok: true }]);
  const fetched = sw.calls.slice(before);
  assert.deepEqual(
    [...new Set(fetched.map((call) => call.url))].sort(),
    [...local].sort(),
    "hanya berkas lokal yang diunduh ulang, tanpa CDN",
  );
  for (const call of fetched) assert.equal(call.init?.cache, "reload", `harus melewati cache HTTP: ${call.url}`);
  const after = await shellState(sw);
  for (const url of local) assert.equal(after.texts.get(url), `v2 ${url}`, url);
  for (const url of CDN_URLS) assert.equal(after.texts.get(url), `v1 ${url}`, `CDN tidak boleh berubah: ${url}`);
  assert.deepEqual([...after.urls].sort(), [...urlsBefore].sort(), "tidak boleh ada kunci cache baru atau hilang");
});

test("15 refresh-shell gagal (jaringan putus, HTTP 500, atau gagal menyimpan) membalas ok false dan shell lama utuh", async () => {
  const failures = {
    "jaringan putus": (url) => Promise.reject(new TypeError("putus")),
    "HTTP 500": (url) => Promise.resolve(respond(url, "galat", { status: 500 })),
    "bukan basic": (url) => Promise.resolve(typed("opaque", "lintas")),
  };
  for (const [label, failOne] of Object.entries(failures)) {
    const sw = loadServiceWorker();
    await sw.install();
    const baseline = await shellState(sw);
    sw.setFetch((req) => {
      const url = urlOf(req);
      return url.endsWith("js/app.js") ? failOne(url) : Promise.resolve(respond(url, `v2 ${url}`));
    });
    const { replies } = await sw.dispatchMessage({ type: "refresh-shell" });
    assert.deepEqual(replies, [{ ok: false }], label);
    const after = await shellState(sw);
    for (const [url, text] of baseline.texts) assert.equal(after.texts.get(url), text, `${label}: berubah ${url}`);
  }

  // Kegagalan menyimpan di tengah jalan (mis. kuota): berkas yang sudah tertulis dikembalikan.
  const sw = loadServiceWorker();
  await sw.install();
  const baseline = await shellState(sw);
  const realPut = baseline.cache.put.bind(baseline.cache);
  let puts = 0;
  baseline.cache.put = async (req, res) => {
    puts++;
    if (puts === 3) throw new Error("kuota penuh");
    return realPut(req, res);
  };
  sw.setFetch(versioned("v2"));
  const { replies } = await sw.dispatchMessage({ type: "refresh-shell" });
  assert.deepEqual(replies, [{ ok: false }]);
  baseline.cache.put = realPut;
  const after = await shellState(sw);
  for (const [url, text] of baseline.texts) assert.equal(after.texts.get(url), text, `kuota: berubah ${url}`);
});

test("16 skip-waiting memanggil self.skipWaiting hanya lewat pesan; pesan lain atau tanpa port tidak melempar", async () => {
  const sw = loadServiceWorker();
  await sw.install();
  await sw.activate();
  assert.equal(sw.skipped(), 0, "install dan activate tidak boleh memanggil skipWaiting sendiri");
  await sw.dispatchMessage({ type: "skip-waiting" });
  assert.equal(sw.skipped(), 1);
  for (const data of [{ type: "lain" }, {}, null, undefined, "teks"]) {
    const { replies } = await sw.dispatchMessage(data);
    assert.deepEqual(replies, []);
  }
  assert.equal(sw.skipped(), 1);
  // refresh-shell tanpa port balasan tetap tidak boleh melempar.
  await assert.doesNotReject(sw.dispatchMessage({ type: "refresh-shell" }, { withPort: false }));
});

test("17 SHELL_VERSION naik dari v10 (T-032), rank.js di LOCAL_ASSETS, dan revalidasi latar belakang dihapus dari sw.js", () => {
  const source = read("sw.js");
  const match = source.match(/const SHELL_VERSION = "v(\d+)"/);
  assert.ok(match, "SHELL_VERSION tidak ditemukan");
  assert.ok(Number(match[1]) >= 11, `SHELL_VERSION harus >= v11, sekarang v${match[1]}`);
  assert.doesNotMatch(source, /function revalidate|no-cache/);
  assert.ok(source.includes('"./js/app-update.js"'), "app-update.js belum ada di LOCAL_ASSETS");
  assert.ok(source.includes('"./pages/search/rank.js"'), "rank.js belum ada di LOCAL_ASSETS");
});
