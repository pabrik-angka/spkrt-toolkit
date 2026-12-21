// Service worker SPKRT Toolkit (T-010, D-026; diperbarui T-029, D-045). Skrip klasik, tanpa import.
// - Precache shell lokal + 5 URL CDN ter-pin (semua atau tidak sama sekali).
// - Shell lokal dan CDN: cache dulu TANPA revalidasi latar belakang. Shell hanya diganti lewat pesan
//   "refresh-shell" (tombol Update aplikasi) atau saat sw.js berubah (worker baru).
// - Pesan dari halaman: "refresh-shell" (unduh semua berkas lokal dulu, baru tulis; balasan {ok} lewat port
//   pertama) dan "skip-waiting" (satu-satunya jalan memanggil skipWaiting).
// - ./data/** tidak dicegat (D-018 butir 8); cache spkrt-data-v1 milik js/sync.js tidak disentuh.
// - Permintaan lintas-origin non-CDN (mis. api.github.com untuk cek versi) diteruskan apa adanya.
// - Tanpa skipWaiting otomatis agar tab terbuka tidak mencampur modul lama dan baru.
// Naikkan SHELL_VERSION hanya bila daftar precache atau kontrak ekspor antar-modul berubah.

const SHELL_VERSION = "v14";
const SHELL_PREFIX = "spkrt-shell-";
const SHELL_CACHE = SHELL_PREFIX + SHELL_VERSION;

// "./" sengaja tidak di-precache: navigasi disajikan dari ./index.html.
const LOCAL_ASSETS = [
  "./index.html",
  "./manifest.json",
  "./css/app.css",
  "./js/app.js",
  "./js/theme.js",
  "./js/toast.js",
  "./js/app-update.js",
  "./js/db.js",
  "./js/db-worker.js",
  "./js/db-queries.js",
  "./js/sync.js",
  "./pages/search/search.js",
  "./pages/search/controller.js",
  "./pages/search/format.js",
  "./pages/search/drilldown.js",
  "./pages/search/highlight.js",
  "./pages/search/rank.js",
  "./pages/search/voice.js",
  "./pages/scan/match.js",
  "./pages/scan/gemini.js",
  "./pages/scan/rows.js",
  "./pages/scan/store.js",
  "./pages/scan/crop-math.js",
  "./pages/scan/crop.js",
  "./pages/scan/scan.js",
  "./rules/blok-iv1.json",
  "./pages/lembar/art-model.js",
  "./pages/lembar/rules.js",
  "./pages/lembar/rt-store.js",
  "./pages/lembar/transfer.js",
  "./pages/lembar/dokumen-s.js",
  "./assets/icons/camera.png",
  "./assets/icons/search.png",
  "./assets/icons/mic.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-maskable-512.png",
  "./assets/icons/apple-touch-icon.png",
  "./assets/icons/favicon.ico",
];

const SQLITE_PREFIX = "https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/";
const CDN_ASSETS = [
  "https://cdn.jsdelivr.net/npm/daisyui@5",
  "https://cdn.jsdelivr.net/npm/daisyui@5/themes.css",
  "https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4",
  `${SQLITE_PREFIX}sqlite-wasm/jswasm/sqlite3.mjs`,
  `${SQLITE_PREFIX}sqlite-wasm/jswasm/sqlite3.wasm`,
];

const scopeUrl = (path) => new URL(path, self.registration.scope).href;

async function precache() {
  const cache = await caches.open(SHELL_CACHE);
  await cache.addAll([
    ...LOCAL_ASSETS.map((path) => new Request(scopeUrl(path), { cache: "reload" })),
    // mode cors: respons opaque (no-cors) membuat precache gagal.
    ...CDN_ASSETS.map((url) => new Request(url, { mode: "cors", credentials: "omit" })),
  ]);
}

async function removeOldShells() {
  const keys = await caches.keys();
  await Promise.all(
    keys.filter((key) => key.startsWith(SHELL_PREFIX) && key !== SHELL_CACHE).map((key) => caches.delete(key)),
  );
  await self.clients.claim();
}

// Kegagalan menyimpan (mis. kuota) tidak boleh menggagalkan respons.
async function store(cache, key, response) {
  try {
    await cache.put(key, response);
  } catch (error) {
    console.warn("sw: gagal menyimpan ke cache", key, error);
  }
}

// Unduh SEMUA berkas lokal dulu (cache HTTP dilewati), baru tulis ke cache. Satu kegagalan unduh tidak
// mengubah satu berkas pun; kegagalan menyimpan di tengah jalan (mis. kuota) mengembalikan berkas yang
// sudah tertulis, sehingga shell lama tetap utuh (Review Focus T-029).
async function refreshShell() {
  const cache = await caches.open(SHELL_CACHE);
  const fresh = await Promise.all(
    LOCAL_ASSETS.map(async (path) => {
      const url = scopeUrl(path);
      const response = await fetch(url, { cache: "reload" });
      if (!response.ok || response.type !== "basic") throw new Error(`refresh-shell: ${url} ${response.status}`);
      return [url, response];
    }),
  );
  const previous = new Map();
  for (const [url] of fresh) previous.set(url, await cache.match(url, { ignoreVary: true }));
  const written = [];
  try {
    for (const [url, response] of fresh) {
      await cache.put(url, response);
      written.push(url);
    }
  } catch (error) {
    for (const url of written) {
      const old = previous.get(url);
      if (old) await cache.put(url, old).catch(() => {});
    }
    throw error;
  }
}

async function fromShell(event, key) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(key, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(event.request);
  if (response.ok && response.type === "basic") await store(cache, key, response.clone());
  return response;
}

async function fromCdn(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request.url, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await store(cache, request.url, response.clone());
  return response;
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(removeOldShells());
});

// Pesan dari halaman (D-045). Hanya klien same-origin yang bisa mengirim ke worker ini.
self.addEventListener("message", (event) => {
  const type = event.data?.type;
  if (type === "skip-waiting") {
    event.waitUntil(self.skipWaiting());
    return;
  }
  if (type === "refresh-shell") {
    const port = event.ports?.[0];
    event.waitUntil(
      refreshShell()
        .then(() => true)
        .catch((error) => {
          console.warn("sw: refresh-shell gagal", error);
          return false;
        })
        .then((ok) => port?.postMessage({ ok })),
    );
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (CDN_ASSETS.includes(url.href) || url.href.startsWith(SQLITE_PREFIX)) {
    event.respondWith(fromCdn(request));
    return;
  }

  const scope = self.registration.scope;
  if (!url.href.startsWith(scope)) return;
  if (url.href.startsWith(scopeUrl("./data/"))) return;
  if (url.pathname === new URL("./sw.js", scope).pathname) return;

  // Navigasi apa pun dalam scope (termasuk "/" dan ?query) memakai index.html.
  const key = request.mode === "navigate" ? scopeUrl("./index.html") : request.url;
  event.respondWith(fromShell(event, key));
});
