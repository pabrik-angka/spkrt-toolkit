// Sync Manager (T-007, D-018): buka DB master lokal secepatnya, lalu cek versi
// jarak jauh (`excel_sha256`, D-010) dan perbarui DB secara aman.
//
// - Versi lokal dibaca dari tabel `meta` di dalam DB (tanpa localStorage).
// - `openDatabase` hanya membuka DB lokal (OPFS, Cache API, atau unduh bila belum ada)
//   dan tidak menyentuh hierarchy.json; `syncDatabase` = openDatabase + cek versi + pembaruan.
// - Satu salinan (D-016 butir 2c): biner .sqlite masuk Cache API hanya bila backend
//   `memory`; bila `opfs-sahpool`, sisa salinan di Cache API dihapus.
// - Progress lewat subscribe(listener) dan getStatus().progress.
// Semua dependensi (fetch, Cache API, klien DB) disuntik agar bisa diuji di Node.

const BACKEND_MEMORY = "memory";
const BACKEND_OPFS = "opfs-sahpool";

export type HierarchyNode = {
  kode: string;
  level: string;
  nama: string;
  parent_kode?: string | null;
  children?: HierarchyNode[];
  [key: string]: unknown;
};
export interface HierarchyData {
  excel_sha256: string;
  items: HierarchyNode[];
  build_utc?: string | null;
}
export interface DbMeta {
  excel_sha256?: string | null;
}
export interface DbInfo {
  backend?: string | null;
  meta?: DbMeta | null;
}
export interface SyncDbClient {
  isReady(): boolean;
  getMeta(): Promise<DbMeta | null | undefined>;
  init(bufferProvider: () => Promise<ArrayBuffer>): Promise<DbInfo | null | undefined>;
  reload(buffer: ArrayBuffer): Promise<DbInfo | null | undefined>;
}
interface Chunk {
  done: boolean;
  value?: Uint8Array;
}
export interface ResponseLike {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  body?: { getReader?: () => { read(): Promise<Chunk>; cancel(reason?: unknown): Promise<unknown> } } | null;
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
}
export interface CacheStorageLike {
  open(name: string): Promise<{
    match(url: string): Promise<ResponseLike | undefined>;
    put(url: string, response: Response): Promise<void>;
    delete(url: string): Promise<boolean>;
  }>;
}
export interface SyncOptions {
  hierarchyUrl?: string;
  dbUrl?: string;
  cacheName?: string;
  fetchImpl?: (url: string, init: { cache: "no-store"; signal?: AbortSignal }) => Promise<ResponseLike>;
  cacheStorage?: CacheStorageLike | null;
  remoteTimeoutMs?: number;
  downloadStallMs?: number;
}
export type SyncState =
  | "idle" | "opening" | "downloading" | "ready" | "checking" | "offline-fallback" | "error" | "version-mismatch";
export interface SyncStatus {
  state: SyncState;
  backend: string | null;
  dbSha256: string | null;
  remoteSha256: string | null;
  hierarchySha256: string | null;
  buildUtc: string | null;
  progress: { loaded: number; total: number | null } | null;
  error: string | null;
}
export interface OpenResult {
  backend: string | null;
  dbSha256: string | null;
  downloaded: boolean;
}
export interface SyncResult {
  state: SyncState;
  updated: boolean;
  backend: string | null;
  dbSha256: string | null;
  remoteSha256: string | null;
  error: string | null;
}

function errorMessage(error: unknown) {
  return String((error as { message?: unknown } | null | undefined)?.message ?? error);
}

function copyStatus(status: SyncStatus): SyncStatus {
  return { ...status, progress: status.progress ? { ...status.progress } : null };
}

/** Validasi dokumen hierarchy.json (dipakai loadHierarchy dan cek versi). */
async function parseHierarchy(res: ResponseLike | null | undefined): Promise<HierarchyData> {
  if (!res || !res.ok) throw new Error(`hierarchy.json: HTTP ${res?.status ?? "?"}`);
  let data: Partial<HierarchyData> | null;
  try {
    data = (await res.json()) as Partial<HierarchyData> | null;
  } catch {
    throw new Error("hierarchy.json: bukan JSON yang valid");
  }
  if (!data || !Array.isArray(data.items) || typeof data.excel_sha256 !== "string" || data.excel_sha256 === "") {
    throw new Error("hierarchy.json: format tidak valid (items / excel_sha256)");
  }
  return data as HierarchyData;
}

function parseTotal(headers: ResponseLike["headers"]) {
  if (headers.get("content-encoding")) return null;
  const raw = headers.get("content-length");
  if (raw === null || !/^\d+$/.test(raw.trim())) return null;
  return Number(raw.trim());
}

function concatChunks(chunks: Uint8Array[], length: number): ArrayBuffer {
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}

export function createSyncManager({
  hierarchyUrl = "./data/hierarchy.json",
  dbUrl = "./data/master-komoditas.sqlite",
  cacheName = "spkrt-data-v1",
  fetchImpl = globalThis.fetch.bind(globalThis),
  cacheStorage = globalThis.caches ?? null,
  remoteTimeoutMs = 8000,
  downloadStallMs = 15000,
}: SyncOptions = {}) {
  const status: SyncStatus = {
    state: "idle",
    backend: null,
    dbSha256: null,
    remoteSha256: null,
    hierarchySha256: null,
    buildUtc: null,
    progress: null,
    error: null,
  };
  const listeners = new Set<(status: SyncStatus) => void>();
  let openPromise: Promise<OpenResult> | null = null;
  let syncPromise: Promise<SyncResult> | null = null;

  function emit(patch: Partial<SyncStatus>) {
    Object.assign(status, patch);
    for (const listener of [...listeners]) {
      try {
        listener(copyStatus(status));
      } catch {
        // Listener yang error tidak boleh mengganggu sinkronisasi.
      }
    }
  }

  // --- Cache API: semua kegagalan (termasuk kuota) ditelan. ---
  async function openCache() {
    if (!cacheStorage) return null;
    try {
      return await cacheStorage.open(cacheName);
    } catch {
      return null;
    }
  }

  async function cacheMatch(url: string) {
    const cache = await openCache();
    if (!cache) return undefined;
    try {
      return await cache.match(url);
    } catch {
      return undefined;
    }
  }

  async function cachePut(url: string, response: Response) {
    const cache = await openCache();
    if (!cache) return false;
    try {
      await cache.put(url, response);
      return true;
    } catch {
      return false;
    }
  }

  async function cacheDelete(url: string) {
    const cache = await openCache();
    if (!cache) return false;
    try {
      return await cache.delete(url);
    } catch {
      return false;
    }
  }

  function putHierarchy(data: HierarchyData) {
    const body = JSON.stringify(data);
    return cachePut(hierarchyUrl, new Response(body, { headers: { "content-type": "application/json" } }));
  }

  function putDb(buffer: ArrayBuffer) {
    return cachePut(dbUrl, new Response(buffer, { headers: { "content-type": "application/octet-stream" } }));
  }

  async function readCachedDb() {
    const res = await cacheMatch(dbUrl);
    if (!res) return null;
    try {
      const buffer = await res.arrayBuffer();
      return buffer.byteLength > 0 ? buffer : null;
    } catch {
      return null;
    }
  }

  async function applyBackendCacheRule(backend: string | null, freshBuffer: ArrayBuffer | null) {
    if (backend === BACKEND_MEMORY) {
      if (freshBuffer) await putDb(freshBuffer);
    } else if (backend === BACKEND_OPFS) {
      await cacheDelete(dbUrl);
    }
  }

  function setHierarchyStatus(data: HierarchyData) {
    emit({ hierarchySha256: data.excel_sha256, buildUtc: data.build_utc ?? null });
  }

  // --- Unduhan DB dengan progress dan batas stagnan (D-019 butir 1). ---
  // Unduhan dibatalkan bila tidak ada byte baru selama downloadStallMs; timer di-reset tiap chunk.
  // Memakai setTimeout (bukan AbortSignal.timeout, D-019 butir 2) dan selalu dibersihkan di finally.
  async function downloadDb() {
    const controller = new AbortController();
    // Fetch palsu / reader / arrayBuffer bisa mengabaikan signal, jadi tiap await diadu (race)
    // dengan promise ini. catch kosong mencegah unhandled rejection bila tidak ada yang menunggunya.
    const aborted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
    });
    aborted.catch(() => {});
    let timer: ReturnType<typeof setTimeout> | undefined;
    const armTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        controller.abort(new DOMException(`unduhan macet: tidak ada data selama ${downloadStallMs} ms`, "TimeoutError"));
      }, downloadStallMs);
    };
    armTimer();
    try {
      const res = await Promise.race([fetchImpl(dbUrl, { cache: "no-store", signal: controller.signal }), aborted]);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const total = parseTotal(res.headers);
      emit({ state: "downloading", progress: { loaded: 0, total } });
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        for (;;) {
          let step;
          try {
            step = await Promise.race([reader.read(), aborted]);
          } catch (error) {
            if (controller.signal.aborted) reader.cancel(error).catch(() => {});
            throw error;
          }
          const { done, value } = step;
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          armTimer();
          chunks.push(value);
          loaded += value.byteLength;
          emit({ progress: { loaded, total } });
        }
      } else {
        // Tanpa stream tidak ada chunk: batas stagnan menjadi batas total.
        const whole = new Uint8Array(await Promise.race([res.arrayBuffer(), aborted]));
        chunks.push(whole);
        loaded = whole.byteLength;
        emit({ progress: { loaded, total } });
      }
      if (loaded === 0) throw new Error("unduhan kosong: 0 byte");
      if (total !== null && loaded !== total) {
        throw new Error(`unduhan terpotong: ${loaded} dari ${total} byte`);
      }
      return concatChunks(chunks, loaded);
    } finally {
      clearTimeout(timer);
    }
  }

  // --- Pintu publik. ---
  async function loadHierarchy() {
    const cached = await cacheMatch(hierarchyUrl);
    if (cached) {
      try {
        const data = await parseHierarchy(cached);
        setHierarchyStatus(data);
        return { data, source: "cache" };
      } catch {
        // Entri cache rusak: ambil ulang dari jaringan.
      }
    }
    const res = await fetchImpl(hierarchyUrl, { cache: "no-store" });
    const data = await parseHierarchy(res);
    await putHierarchy(data);
    setHierarchyStatus(data);
    return { data, source: "network" };
  }

  async function runOpen(dbClient: SyncDbClient): Promise<OpenResult> {
    emit({ state: "opening", progress: null, error: null });
    try {
      let backend: string | null;
      let dbSha256: string | null;
      let downloaded = false;
      let freshBuffer: ArrayBuffer | null = null;
      if (dbClient.isReady()) {
        const meta = await dbClient.getMeta();
        backend = status.backend;
        dbSha256 = meta?.excel_sha256 ?? null;
      } else {
        const bufferProvider = async () => {
          const cachedBuffer = await readCachedDb();
          if (cachedBuffer) return cachedBuffer;
          const buffer = await downloadDb();
          downloaded = true;
          freshBuffer = buffer;
          return buffer;
        };
        const info = await dbClient.init(bufferProvider);
        backend = info?.backend ?? null;
        dbSha256 = info?.meta?.excel_sha256 ?? null;
        if (dbSha256 === null) {
          const meta = await dbClient.getMeta();
          dbSha256 = meta?.excel_sha256 ?? null;
        }
      }
      // Biner baru masuk cache hanya sesudah init sukses (dan hanya untuk backend memory).
      await applyBackendCacheRule(backend, freshBuffer);
      emit({ state: "ready", backend, dbSha256, progress: null, error: null });
      return { backend, dbSha256, downloaded };
    } catch (error) {
      emit({ state: "error", progress: null, error: errorMessage(error) });
      throw error;
    }
  }

  function openDatabase(dbClient: SyncDbClient) {
    if (!openPromise) {
      // Single-flight selama berjalan; dibersihkan sesudah selesai agar panggilan
      // berikutnya membaca meta terbaru dan kegagalan bisa diulang.
      openPromise = runOpen(dbClient).finally(() => {
        openPromise = null;
      });
    }
    return openPromise;
  }

  function finish(result: SyncResult) {
    emit({
      state: result.state,
      backend: result.backend,
      dbSha256: result.dbSha256,
      remoteSha256: result.remoteSha256,
      progress: null,
      error: result.error,
    });
    return result;
  }

  async function runSync(dbClient: SyncDbClient, force: boolean): Promise<SyncResult> {
    const opened = await openDatabase(dbClient);
    let backend = opened.backend;
    let dbSha256 = opened.dbSha256;

    emit({ state: "checking", remoteSha256: null, progress: null, error: null });
    let remote: HierarchyData;
    // Batas waktu cek versi. Sengaja tidak memakai AbortSignal.timeout: di Node timernya
    // di-unref sehingga event loop bisa selesai sebelum abort terpicu. Timer ini dibersihkan
    // sesudah cek selesai (termasuk membaca body), jadi tidak menahan apa pun.
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new DOMException(`cek versi melebihi ${remoteTimeoutMs} ms`, "TimeoutError"));
    }, remoteTimeoutMs);
    try {
      const res = await fetchImpl(hierarchyUrl, { cache: "no-store", signal: controller.signal });
      remote = await parseHierarchy(res);
    } catch (error) {
      return finish({ state: "offline-fallback", updated: false, backend, dbSha256, remoteSha256: null, error: errorMessage(error) });
    } finally {
      clearTimeout(timer);
    }
    const remoteSha256 = remote.excel_sha256;
    emit({ remoteSha256 });

    if (!force && remoteSha256 === dbSha256) {
      await putHierarchy(remote);
      setHierarchyStatus(remote);
      return finish({ state: "ready", updated: false, backend, dbSha256, remoteSha256, error: null });
    }

    try {
      const buffer = await downloadDb();
      const info = await dbClient.reload(buffer);
      backend = info?.backend ?? backend;
      dbSha256 = info?.meta?.excel_sha256 ?? (await dbClient.getMeta())?.excel_sha256 ?? null;
      await applyBackendCacheRule(backend, buffer);
    } catch (error) {
      return finish({ state: "error", updated: false, backend, dbSha256, remoteSha256, error: errorMessage(error) });
    }

    if (dbSha256 === remoteSha256) {
      await putHierarchy(remote);
      setHierarchyStatus(remote);
      return finish({ state: "ready", updated: true, backend, dbSha256, remoteSha256, error: null });
    }
    return finish({ state: "version-mismatch", updated: true, backend, dbSha256, remoteSha256, error: null });
  }

  function syncDatabase(dbClient: SyncDbClient, { force = false } = {}) {
    if (!syncPromise) {
      syncPromise = runSync(dbClient, force).finally(() => {
        syncPromise = null;
      });
    }
    return syncPromise;
  }

  return {
    loadHierarchy,
    openDatabase,
    syncDatabase,
    getStatus() {
      return copyStatus(status);
    },
    subscribe(listener: (status: SyncStatus) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
