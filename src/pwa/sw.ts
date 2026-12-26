// Service worker SPKRT Toolkit (T-057, D-059, D-045): precache injeksi VitePWA + 2 URL CDN sqlite-wasm.
// Tanpa import/export agar bisa diuji langsung di node:vm dengan stripTypeScriptTypes.

type PrecacheEntry = string | { url: string; revision: string | null };

interface SwMessagePort {
  postMessage(message: { ok: boolean }): void;
}

interface SwWaitEvent {
  waitUntil(promise: Promise<unknown>): void;
}

interface SwMessageEvent extends SwWaitEvent {
  data?: { type?: unknown } | null;
  ports?: ReadonlyArray<SwMessagePort>;
}

interface SwFetchEvent extends SwWaitEvent {
  request: Request;
  respondWith(response: Promise<Response>): void;
}

interface SwGlobal {
  addEventListener(type: "install" | "activate", listener: (event: SwWaitEvent) => void): void;
  addEventListener(type: "message", listener: (event: SwMessageEvent) => void): void;
  addEventListener(type: "fetch", listener: (event: SwFetchEvent) => void): void;
  registration: { scope: string };
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
}

const sw = self as unknown as SwGlobal;

const SHELL_PREFIX = "spkrt-shell-";
const SQLITE_PREFIX = "https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/";
const CDN_ASSETS = [
  `${SQLITE_PREFIX}sqlite-wasm/jswasm/sqlite3.mjs`,
  `${SQLITE_PREFIX}sqlite-wasm/jswasm/sqlite3.wasm`,
];

const MANIFEST_ENTRIES: PrecacheEntry[] = self.__WB_MANIFEST ?? [];

function hashPrecache(entries: PrecacheEntry[], cdnAssets: string[]): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const feed = (text: string) => {
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    }
  };
  for (const entry of entries) {
    if (typeof entry === "string") {
      feed(entry);
    } else {
      feed(`${entry.url}@${entry.revision ?? ""}`);
    }
    feed("|");
  }
  for (const url of cdnAssets) {
    feed(url);
    feed("|");
  }
  return `${h1.toString(36)}${h2.toString(36)}`;
}

const SHELL_CACHE = `${SHELL_PREFIX}${hashPrecache(MANIFEST_ENTRIES, CDN_ASSETS)}`;

const entryUrl = (entry: PrecacheEntry) => (typeof entry === "string" ? entry : entry.url);
const scopeUrl = (path: string) => new URL(path, sw.registration.scope).href;

async function precache() {
  const cache = await caches.open(SHELL_CACHE);
  const localRequests = MANIFEST_ENTRIES.map((entry) => new Request(scopeUrl(entryUrl(entry)), { cache: "reload" }));
  const cdnRequests = CDN_ASSETS.map((url) => new Request(url, { mode: "cors", credentials: "omit" }));
  await cache.addAll([...localRequests, ...cdnRequests]);
}

async function removeOldShells() {
  const keys = await caches.keys();
  await Promise.all(
    keys.filter((key) => key.startsWith(SHELL_PREFIX) && key !== SHELL_CACHE).map((key) => caches.delete(key)),
  );
  await sw.clients.claim();
}

async function store(cache: Cache, key: string, response: Response) {
  try {
    await cache.put(key, response);
  } catch (error) {
    console.warn("sw: gagal menyimpan ke cache", key, error);
  }
}

async function fromShell(request: Request, key: string): Promise<Response> {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(key, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") await store(cache, key, response.clone());
  return response;
}

async function fromCdn(request: Request): Promise<Response> {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request.url, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await store(cache, request.url, response.clone());
  return response;
}

sw.addEventListener("install", (event) => {
  event.waitUntil(precache());
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(removeOldShells());
});

// Pesan dari halaman (D-045). Aset ber-hash diganti lewat worker baru, sehingga refresh-shell
// tanpa worker baru membalas { ok: false }. skipWaiting hanya dipanggil lewat pesan skip-waiting.
sw.addEventListener("message", (event) => {
  const type = event.data?.type;
  if (type === "skip-waiting") {
    event.waitUntil(sw.skipWaiting());
    return;
  }
  if (type === "refresh-shell") {
    event.ports?.[0]?.postMessage({ ok: false });
  }
});

sw.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (CDN_ASSETS.includes(url.href) || url.href.startsWith(SQLITE_PREFIX)) {
    event.respondWith(fromCdn(request));
    return;
  }

  const scope = sw.registration.scope;
  if (!url.href.startsWith(scope)) return;
  if (url.href.startsWith(scopeUrl("./data/"))) return;
  if (url.pathname === new URL("./sw.js", scope).pathname) return;

  const key = request.mode === "navigate" ? scopeUrl("./index.html") : request.url;
  event.respondWith(fromShell(request, key));
});
